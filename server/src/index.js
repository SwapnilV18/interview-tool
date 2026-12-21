import { timingSafeEqual } from 'node:crypto'
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import pg from 'pg'

import { RankError, questionRowId, questionsToCsv, rankQuestions } from './questions.js'
import { JavaRunError, findJavaProblem, javaLimits, runJava } from './javaRun.js'

/*
  API server for the Interview Tool, for the home Linux machine.

  It stores shared questionnaires, shared assessments, sample-challenge
  attempts and newsletter emails in PostgreSQL. The React app (hosted on
  GitHub Pages) calls this server through a Cloudflare Tunnel. The Postgres
  container listens on a non-default host port, set in server/.env.
*/

const PORT = Number(process.env.PORT || 18080)
const ADMIN_USER = (process.env.ADMIN_USER || 'admin').trim()
const ADMIN_KEY = (process.env.ADMIN_KEY || '').trim()

/* AI ranking for CSV uploads without a Rank column. Any OpenAI-compatible endpoint works. */
const LLM_API_KEY = (process.env.LLM_API_KEY || '').trim()
const LLM_API_URL = (process.env.LLM_API_URL || 'https://api.openai.com/v1/chat/completions').trim()
const LLM_MODEL = (process.env.LLM_MODEL || 'gpt-4o-mini').trim()
const MAX_QUESTION_ROWS = 2000
const ORIGINS = (process.env.ALLOWED_ORIGINS || '*')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

const pool = process.env.DATABASE_URL
  ? new pg.Pool({ connectionString: process.env.DATABASE_URL })
  : new pg.Pool({
      host: process.env.PGHOST || 'db',
      port: Number(process.env.PGPORT || 5432),
      user: process.env.PGUSER || 'interview',
      password: process.env.PGPASSWORD || '',
      database: process.env.PGDATABASE || 'interview_tool',
    })

const SCHEMA = `
create table if not exists shared_documents (
  kind text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  expires_at timestamptz,
  primary key (kind, id)
);
alter table shared_documents add column if not exists expires_at timestamptz;
create table if not exists attempts (
  id text primary key,
  data jsonb not null,
  score integer not null,
  created_at timestamptz not null default now()
);
create table if not exists subscribers (
  email text primary key,
  created_at timestamptz not null default now()
);
create table if not exists questions (
  id text primary key,
  topic text not null,
  subtopic text not null,
  prompt text not null,
  options jsonb not null,
  answer integer not null,
  explanation text not null default '',
  rank integer not null default 4,
  ranked_by text not null default 'csv',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
`

async function initDb() {
  for (let i = 1; i <= 20; i++) {
    try {
      await pool.query(SCHEMA)
      return
    } catch (err) {
      if (i === 20) throw err
      console.error(`Database not ready (${err.code || err.message}). Retry ${i}/20…`)
      await new Promise((r) => setTimeout(r, 2000))
    }
  }
}

const app = new Hono()

app.use(
  '*',
  cors({
    origin: (origin) => {
      if (!origin) return '*'
      if (ORIGINS.includes('*')) return origin
      return ORIGINS.includes(origin) ? origin : null
    },
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['content-type', 'x-admin-user', 'x-admin-key'],
    maxAge: 86400,
  }),
)

async function body(c) {
  try {
    const v = await c.req.json()
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

function serverError(c, err) {
  console.error(err)
  return c.json({ error: 'Server error. Try again.' }, 500)
}

/*
  Admin routes need the username and password (ADMIN_USER and ADMIN_KEY in
  server/.env). With no ADMIN_KEY they stay locked. Ten wrong tries from one
  address block it for a minute.
*/
const loginFails = new Map()

const sameText = (a, b) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

const requireAdmin = async (c, next) => {
  if (!ADMIN_KEY) return c.json({ error: 'Admin login is off. Set ADMIN_KEY in server/.env.' }, 503)
  const ip = c.req.header('cf-connecting-ip') || 'local'
  const now = Date.now()
  const fails = (loginFails.get(ip) || []).filter((t) => now - t < 60000)
  if (fails.length >= 10) return c.json({ error: 'Too many wrong tries. Wait a minute and try again.' }, 429)
  const userOk = sameText(c.req.header('x-admin-user') || '', ADMIN_USER)
  const keyOk = sameText(c.req.header('x-admin-key') || '', ADMIN_KEY)
  if (!userOk || !keyOk) {
    if (loginFails.size > 5000) loginFails.clear()
    loginFails.set(ip, [...fails, now])
    return c.json({ error: 'Wrong username or password.' }, 401)
  }
  await next()
}

const id = (prefix) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`
const sharedId = (raw) => (/^[a-z0-9][a-z0-9-]{3,63}$/i.test(raw) ? raw : null)

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const isEmail = (v) => EMAIL.test(v)
const str = (v) => (typeof v === 'string' ? v.trim() : '')

function scoreAttempt(passed, total, aiPrompts, pastes) {
  const correctness = Math.round((passed / Math.max(total, 1)) * 100)
  const penalty = Math.min(10, pastes * 2) + Math.max(0, aiPrompts - 4) * 2
  return Math.max(0, Math.min(100, correctness - penalty))
}

app.get('/api/health', async (c) => {
  try {
    await pool.query('select 1')
    return c.json({ ok: true, db: 'up' })
  } catch {
    return c.json({ ok: false, db: 'down' }, 503)
  }
})

app.get('/api/admin/check', requireAdmin, (c) => c.json({ ok: true }))

/* Shared papers and assessments: the admin page publishes one, the candidate page reads it by id. */

app.get('/api/quiz/:id', async (c) => {
  const key = sharedId(c.req.param('id'))
  if (!key) return c.json({ error: 'Questionnaire not found.' }, 404)
  try {
    const r = await pool.query('select data from shared_documents where kind = $1 and id = $2', ['quiz', key])
    if (!r.rowCount) return c.json({ error: 'Questionnaire not found.' }, 404)
    return c.json({ questionnaire: r.rows[0].data })
  } catch (err) {
    return serverError(c, err)
  }
})

app.put('/api/quiz/:id', requireAdmin, async (c) => {
  const key = sharedId(c.req.param('id'))
  if (!key) return c.json({ error: 'Bad questionnaire id.' }, 400)
  const input = await body(c)
  if (!input || input.id !== key || typeof input.title !== 'string' || !Array.isArray(input.questions)) {
    return c.json({ error: 'Send a questionnaire with id, title and questions.' }, 400)
  }
  try {
    await pool.query(
      `insert into shared_documents (kind, id, data) values ($1, $2, $3::jsonb)
       on conflict (kind, id) do update set data = excluded.data, updated_at = now()`,
      ['quiz', key, JSON.stringify(input)],
    )
    return c.json({ ok: true })
  } catch (err) {
    return serverError(c, err)
  }
})

app.delete('/api/quiz/:id', requireAdmin, async (c) => {
  const key = sharedId(c.req.param('id'))
  if (!key) return c.json({ error: 'Bad questionnaire id.' }, 400)
  try {
    await pool.query('delete from shared_documents where kind = $1 and id = $2', ['quiz', key])
    return c.json({ ok: true })
  } catch (err) {
    return serverError(c, err)
  }
})

/* Admin: every shared assessment, so the Code tests page shows them in every browser and device. */
app.get('/api/assessments', requireAdmin, async (c) => {
  try {
    const r = await pool.query('select data from shared_documents where kind = $1 order by updated_at desc', ['assessment'])
    return c.json({ assessments: r.rows.map((row) => row.data) })
  } catch (err) {
    return serverError(c, err)
  }
})

app.get('/api/assessments/:id', async (c) => {
  const key = sharedId(c.req.param('id'))
  if (!key) return c.json({ error: 'Assessment not found.' }, 404)
  try {
    const r = await pool.query('select data from shared_documents where kind = $1 and id = $2', ['assessment', key])
    if (!r.rowCount) return c.json({ error: 'Assessment not found.' }, 404)
    return c.json({ assessment: r.rows[0].data })
  } catch (err) {
    return serverError(c, err)
  }
})

app.put('/api/assessments/:id', requireAdmin, async (c) => {
  const key = sharedId(c.req.param('id'))
  if (!key) return c.json({ error: 'Bad assessment id.' }, 400)
  const input = await body(c)
  if (!input || input.id !== key || typeof input.name !== 'string' || typeof input.minutes !== 'number' || !Array.isArray(input.questionIds)) {
    return c.json({ error: 'Send an assessment with id, name, minutes and questionIds.' }, 400)
  }
  try {
    await pool.query(
      `insert into shared_documents (kind, id, data) values ($1, $2, $3::jsonb)
       on conflict (kind, id) do update set data = excluded.data, updated_at = now()`,
      ['assessment', key, JSON.stringify(input)],
    )
    return c.json({ ok: true })
  } catch (err) {
    return serverError(c, err)
  }
})

app.delete('/api/assessments/:id', requireAdmin, async (c) => {
  const key = sharedId(c.req.param('id'))
  if (!key) return c.json({ error: 'Bad assessment id.' }, 400)
  try {
    await pool.query('delete from shared_documents where kind = $1 and id = $2', ['assessment', key])
    return c.json({ ok: true })
  } catch (err) {
    return serverError(c, err)
  }
})

/* MGPT candidate links: an admin-issued, single-candidate link with a question count and an
   expiry capped at 2 hours. Uses the same shared_documents table, kind='mgpt-config'. Requires
   the `expires_at timestamptz` column (see the migration note shipped alongside this change). */
const MAX_MGPT_TTL_HOURS = 2
const mgptTtlHours = (raw) => {
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return MAX_MGPT_TTL_HOURS
  return Math.min(n, MAX_MGPT_TTL_HOURS)
}

app.get('/api/mgpt-config/:id', async (c) => {
  const key = sharedId(c.req.param('id'))
  if (!key) return c.json({ error: 'Test link not found.' }, 404)
  try {
    const r = await pool.query('select data, expires_at from shared_documents where kind = $1 and id = $2', ['mgpt-config', key])
    if (!r.rowCount) return c.json({ error: 'Test link not found.' }, 404)
    if (r.rows[0].expires_at && new Date(r.rows[0].expires_at) <= new Date()) {
      return c.json({ error: 'This test link has expired.' }, 410)
    }
    return c.json({ config: r.rows[0].data })
  } catch (err) {
    return serverError(c, err)
  }
})

app.put('/api/mgpt-config/:id', requireAdmin, async (c) => {
  const key = sharedId(c.req.param('id'))
  if (!key) return c.json({ error: 'Bad test id.' }, 400)
  const input = await body(c)
  const candidateName = typeof input?.candidateName === 'string' ? input.candidateName.trim().slice(0, 50) : ''
  const questionCount = Math.min(40, Math.max(5, Math.round(Number(input?.questionCount)) || 20))
  const hours = mgptTtlHours(input?.expiresInHours)
  try {
    const r = await pool.query(
      `insert into shared_documents (kind, id, data, expires_at) values ($1, $2, $3::jsonb, now() + ($4 || ' hours')::interval)
       on conflict (kind, id) do update set data = excluded.data, expires_at = excluded.expires_at, updated_at = now()
       returning expires_at`,
      ['mgpt-config', key, JSON.stringify({ candidateName, questionCount }), hours],
    )
    return c.json({ ok: true, expiresAt: r.rows[0].expires_at })
  } catch (err) {
    return serverError(c, err)
  }
})

/* Question bank: imported CSV questions, ranked 1-7 by the AI model when the row has no rank. */

const publicQuestion = (row) => ({
  id: row.id,
  topicName: row.topic,
  subtopic: row.subtopic,
  prompt: row.prompt,
  options: row.options,
  answer: row.answer,
  explanation: row.explanation,
  rank: row.rank,
  rankedBy: row.ranked_by,
})

function cleanQuestionInput(raw, index) {
  const at = `Question ${index + 1}`
  if (!raw || typeof raw !== 'object') return { error: `${at}: send an object.` }
  const topic = str(raw.topicName ?? raw.topic)
  const subtopic = str(raw.subtopic) || 'General'
  const prompt = str(raw.prompt)
  const options = Array.isArray(raw.options) ? raw.options.map((o) => str(o)) : []
  const answer = raw.answer
  const explanation = str(raw.explanation).slice(0, 600)
  const hasRank = raw.rank !== null && raw.rank !== undefined && raw.rank !== ''
  const rank = hasRank ? Number(raw.rank) : null
  if (!topic || topic.length > 80) return { error: `${at}: topic is missing or too long.` }
  if (subtopic.length > 80) return { error: `${at}: subtopic is too long.` }
  if (!prompt || prompt.length > 600) return { error: `${at}: question is missing or too long.` }
  if (options.length !== 4 || options.some((o) => !o || o.length > 200)) return { error: `${at}: send four choices, each under 200 characters.` }
  if (!Number.isInteger(answer) || answer < 0 || answer > 3) return { error: `${at}: right answer must be 0-3.` }
  if (hasRank && (!Number.isInteger(rank) || rank < 1 || rank > 7)) return { error: `${at}: rank must be a whole number from 1 to 7.` }
  return { value: { topic, subtopic, prompt, options, answer, explanation, rank } }
}

app.get('/api/questions', async (c) => {
  try {
    const r = await pool.query('select id, topic, subtopic, prompt, options, answer, explanation, rank, ranked_by from questions order by topic, subtopic, prompt')
    return c.json({ questions: r.rows.map(publicQuestion) })
  } catch (err) {
    return serverError(c, err)
  }
})

app.post('/api/questions/import', requireAdmin, async (c) => {
  const input = await body(c)
  const rows = Array.isArray(input?.questions) ? input.questions : null
  if (!rows || rows.length === 0) return c.json({ error: 'Send a questions list.' }, 400)
  if (rows.length > MAX_QUESTION_ROWS) return c.json({ error: `Import up to ${MAX_QUESTION_ROWS} questions at a time.` }, 400)
  const clean = []
  for (let i = 0; i < rows.length; i++) {
    const r = cleanQuestionInput(rows[i], i)
    if (r.error) return c.json({ error: r.error }, 422)
    const q = r.value
    clean.push({ ...q, id: questionRowId(q.topic, q.subtopic, q.prompt) })
  }
  const needRank = clean.filter((q) => q.rank === null)
  if (needRank.length > 0 && !LLM_API_KEY) {
    return c.json({ error: 'AI ranking is off. Set LLM_API_KEY in server/.env, or add a Rank column to the CSV.' }, 503)
  }
  let ranks = []
  if (needRank.length > 0) {
    try {
      ranks = await rankQuestions(needRank, { apiKey: LLM_API_KEY, apiUrl: LLM_API_URL, model: LLM_MODEL })
    } catch (err) {
      console.error('AI ranking failed:', err)
      const msg = err instanceof RankError ? err.message : 'The AI service could not be reached.'
      return c.json({ error: `AI ranking failed: ${msg}` }, 502)
    }
  }
  let aiIndex = 0
  for (const q of clean) {
    if (q.rank === null) {
      q.rank = ranks[aiIndex++]
      q.rankedBy = 'llm'
    } else {
      q.rankedBy = 'csv'
    }
  }
  const client = await pool.connect()
  try {
    await client.query('begin')
    for (const q of clean) {
      await client.query(
        `insert into questions (id, topic, subtopic, prompt, options, answer, explanation, rank, ranked_by)
         values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9)
         on conflict (id) do update set topic = excluded.topic, subtopic = excluded.subtopic, prompt = excluded.prompt,
           options = excluded.options, answer = excluded.answer, explanation = excluded.explanation,
           rank = excluded.rank, ranked_by = excluded.ranked_by, updated_at = now()`,
        [q.id, q.topic, q.subtopic, q.prompt, JSON.stringify(q.options), q.answer, q.explanation, q.rank, q.rankedBy],
      )
    }
    await client.query('commit')
  } catch (err) {
    await client.query('rollback').catch(() => {})
    return serverError(c, err)
  } finally {
    client.release()
  }
  return c.json({
    ok: true,
    ranked: needRank.length,
    questions: clean.map((q) => publicQuestion({ ...q, topic: q.topic, ranked_by: q.rankedBy })),
  })
})

app.get('/api/questions/export', requireAdmin, async (c) => {
  try {
    const r = await pool.query('select topic, subtopic, prompt, options, answer, rank from questions order by topic, subtopic, prompt')
    const csv = questionsToCsv(r.rows)
    const day = new Date().toISOString().slice(0, 10)
    return new Response(csv, {
      status: 200,
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="questions-${day}.csv"`,
      },
    })
  } catch (err) {
    return serverError(c, err)
  }
})

/* MGPT live view: the candidate publishes a test session, the Admin page reads all sessions. */

app.put('/api/mgpt/sessions/:id', async (c) => {
  const key = sharedId(c.req.param('id'))
  if (!key) return c.json({ error: 'Bad session id.' }, 400)
  const input = await body(c)
  const session = input?.session
  if (
    !session ||
    typeof session !== 'object' ||
    session.id !== key ||
    typeof session.candidateName !== 'string' ||
    !Array.isArray(session.steps) ||
    session.steps.length > 500
  ) {
    return c.json({ error: 'Send an MGPT session.' }, 400)
  }
  const data = { ...session, candidateName: session.candidateName.slice(0, 50), updatedAt: Date.now() }
  try {
    await pool.query(
      `insert into shared_documents (kind, id, data) values ('mgpt-session', $1, $2::jsonb)
       on conflict (kind, id) do update set data = excluded.data, updated_at = now()`,
      [key, JSON.stringify(data)],
    )
    return c.json({ ok: true })
  } catch (err) {
    return serverError(c, err)
  }
})

app.get('/api/mgpt/sessions', requireAdmin, async (c) => {
  try {
    const r = await pool.query(`select data from shared_documents where kind = 'mgpt-session' order by updated_at desc limit 50`)
    return c.json({ sessions: r.rows.map((row) => row.data) })
  } catch (err) {
    return serverError(c, err)
  }
})

/* Sample coding challenge attempts, used by /demo. */

app.post('/api/attempts/start', async (c) => {
  const input = await body(c)
  if (!input) return c.json({ error: 'Send a JSON object.' }, 400)
  const errors = {}
  const name = str(input.name)
  const email = str(input.email).toLowerCase()
  if (name.length < 2) errors.name = 'Enter your name.'
  else if (name.length > 80) errors.name = 'Keep it under 80 characters.'
  if (!isEmail(email)) errors.email = 'Enter a valid email address.'
  if (input.consent !== true) errors.consent = 'Agree to the assessment terms to start.'
  if (Object.keys(errors).length) return c.json({ error: 'Check the highlighted fields.', fields: errors }, 422)
  return c.json({ ok: true, attemptId: id('a'), candidate: { name, email }, startedAt: new Date().toISOString() })
})

app.post('/api/attempts', async (c) => {
  const input = await body(c)
  if (!input) return c.json({ error: 'Send a JSON object.' }, 400)
  const errors = {}
  const cand = input.candidate && typeof input.candidate === 'object' ? input.candidate : {}
  const name = str(cand.name)
  const email = str(cand.email).toLowerCase()
  if (name.length < 2) errors.name = 'Enter your name.'
  if (!isEmail(email)) errors.email = 'Enter a valid email address.'
  const problemId = str(input.problemId)
  if (!problemId || problemId.length > 80) errors.problemId = 'Unknown challenge.'
  const code = typeof input.code === 'string' ? input.code : ''
  if (!code.trim()) errors.code = 'Write some code before you submit.'
  else if (code.length > 20000) errors.code = 'Code must be under 20,000 characters.'
  const passed = Array.isArray(input.passed) ? input.passed.filter((x) => typeof x === 'string').slice(0, 50) : null
  if (!passed) errors.passed = 'Missing test results.'
  const num = (k, max) => {
    const n = input[k]
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > max) {
      errors[k] = `Invalid ${k}.`
      return 0
    }
    return Math.round(n)
  }
  const total = num('total', 50)
  const durationSec = num('durationSec', 6 * 3600)
  const aiPrompts = num('aiPrompts', 500)
  const pastes = num('pastes', 5000)
  const tabSwitches = num('tabSwitches', 5000)
  if (total === 0) errors.total = 'Invalid total.'
  if (Object.keys(errors).length) return c.json({ error: 'Check the highlighted fields.', fields: errors }, 422)

  const attemptId = id('a')
  const submittedAt = new Date().toISOString()
  const score = scoreAttempt(passed.length, total, aiPrompts, pastes)
  try {
    await pool.query('insert into attempts (id, data, score) values ($1, $2::jsonb, $3)', [
      attemptId,
      JSON.stringify({ candidate: { name, email }, problemId, code, passed, total, durationSec, aiPrompts, pastes, tabSwitches, submittedAt }),
      score,
    ])
  } catch (err) {
    return serverError(c, err)
  }
  return c.json({ ok: true, id: attemptId, score, passed: passed.length, total, submittedAt }, 201)
})

app.post('/api/subscribe', async (c) => {
  const input = await body(c)
  if (!input) return c.json({ error: 'Send a JSON object.' }, 400)
  const email = str(input.email).toLowerCase()
  if (!isEmail(email)) return c.json({ error: 'Check the highlighted fields.', fields: { email: 'Enter a valid email address.' } }, 422)
  try {
    await pool.query('insert into subscribers (email) values ($1) on conflict (email) do nothing', [email])
  } catch (err) {
    return serverError(c, err)
  }
  return c.json({ ok: true })
})

/* Java test runs for code tests. Candidate code runs in Piston, a sandbox in Docker on this machine. */

const runHits = new Map()

function overRunLimit(ip) {
  const now = Date.now()
  const list = (runHits.get(ip) || []).filter((t) => now - t < 60000)
  if (list.length >= 30) {
    runHits.set(ip, list)
    return true
  }
  list.push(now)
  runHits.set(ip, list)
  if (runHits.size > 5000) runHits.clear()
  return false
}

app.post('/api/run/java', async (c) => {
  const ip = c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for') || 'local'
  if (overRunLimit(ip)) return c.json({ error: 'Too many test runs. Wait a minute and try again.' }, 429)
  const input = await body(c)
  if (!input) return c.json({ error: 'Send a JSON object.' }, 400)
  const problem = findJavaProblem(str(input.questionId))
  if (!problem) return c.json({ error: 'Unknown Java question.' }, 404)
  const code = typeof input.code === 'string' ? input.code : ''
  if (!code.trim()) return c.json({ error: 'Write some code before you run the tests.' }, 422)
  if (code.length > javaLimits().maxCode) return c.json({ error: 'Code must be under 20,000 characters.' }, 422)
  try {
    const r = await runJava(problem, code)
    return c.json({ ok: true, ...r })
  } catch (err) {
    if (err instanceof JavaRunError) return c.json({ error: err.message }, err.status)
    return serverError(c, err)
  }
})

app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404))

await initDb()

const server = serve({ fetch: app.fetch, port: PORT, hostname: '0.0.0.0' }, (info) => {
  console.log(`Interview Tool API is listening on port ${info.port}`)
})

const stop = () => {
  server.close(() => {
    void pool.end().finally(() => process.exit(0))
  })
}
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
