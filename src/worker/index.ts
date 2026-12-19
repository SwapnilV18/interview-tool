import { Hono } from 'hono'
import type { Context } from 'hono'

import { scoreAttempt, validateAttempt, validateCandidate, validateDemoRequest, validateInvites, validateSignup, validateSubscribe } from '../shared/validate'
import type { Result } from '../shared/validate'

/*
  The Worker in front of the static site. Every route validates its input with
  the same rules as the page and answers JSON. No candidate code is executed
  here: tests run in the candidate's browser. Shared questionnaires and
  assessments are kept in memory so their candidate links open in any browser
  that can reach this server; wire them to D1 for a durable store.
*/
type Env = { ASSETS: Fetcher }

const app = new Hono<{ Bindings: Env }>()

async function body(c: Context): Promise<Record<string, unknown> | null> {
  try {
    const v = await c.req.json()
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function handle<T>(validate: (input: Record<string, unknown>) => Result<T>, respond: (value: T) => Record<string, unknown>, status: 200 | 201 = 200) {
  return async (c: Context) => {
    const input = await body(c)
    if (!input) return c.json({ error: 'Send a JSON object.' }, 400)
    const r = validate(input)
    if (!r.ok) return c.json({ error: 'Check the highlighted fields.', fields: r.errors }, 422)
    return c.json(respond(r.value), status)
  }
}

const id = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`

app.get('/api/health', (c) => c.json({ ok: true }))

app.post('/api/attempts/start', handle(validateCandidate, (v) => ({ ok: true, attemptId: id('a'), candidate: v, startedAt: new Date().toISOString() })))

app.post(
  '/api/attempts',
  handle(
    validateAttempt,
    (v) => ({
      ok: true,
      id: id('a'),
      score: scoreAttempt(v.passed.length, v.total, v.aiPrompts, v.pastes),
      passed: v.passed.length,
      total: v.total,
      submittedAt: new Date().toISOString(),
    }),
    201,
  ),
)

app.post('/api/demo-request', handle(validateDemoRequest, (v) => ({ ok: true, reference: id('dr'), name: v.name })))

app.post('/api/signup', handle(validateSignup, (v) => ({ ok: true, user: { ...v, id: id('u') } }), 201))

app.post('/api/invites', handle(validateInvites, (v) => ({ ok: true, sent: v.emails.length, emails: v.emails })))

app.post('/api/subscribe', handle(validateSubscribe, () => ({ ok: true })))

/* Shared papers and assessments: an admin publishes one, the candidate page reads it by id. */

const sharedId = (raw: string) => (/^[a-z0-9][a-z0-9-]{3,63}$/i.test(raw) ? raw : null)
const questionnaires = new Map<string, Record<string, unknown>>()
const assessments = new Map<string, Record<string, unknown>>()

app.get('/api/quiz/:id', (c) => {
  const key = sharedId(c.req.param('id'))
  const questionnaire = key ? questionnaires.get(key) : undefined
  if (!key || !questionnaire) return c.json({ error: 'Questionnaire not found.' }, 404)
  return c.json({ questionnaire })
})

app.put('/api/quiz/:id', async (c) => {
  const key = sharedId(c.req.param('id'))
  if (!key) return c.json({ error: 'Bad questionnaire id.' }, 400)
  const input = await body(c)
  if (!input || input.id !== key || typeof input.title !== 'string' || !Array.isArray(input.questions)) {
    return c.json({ error: 'Send a questionnaire with id, title and questions.' }, 400)
  }
  questionnaires.set(key, input)
  return c.json({ ok: true })
})

app.delete('/api/quiz/:id', (c) => {
  const key = sharedId(c.req.param('id'))
  if (!key) return c.json({ error: 'Bad questionnaire id.' }, 400)
  questionnaires.delete(key)
  return c.json({ ok: true })
})

app.get('/api/assessments/:id', (c) => {
  const key = sharedId(c.req.param('id'))
  const assessment = key ? assessments.get(key) : undefined
  if (!key || !assessment) return c.json({ error: 'Assessment not found.' }, 404)
  return c.json({ assessment })
})

app.put('/api/assessments/:id', async (c) => {
  const key = sharedId(c.req.param('id'))
  if (!key) return c.json({ error: 'Bad assessment id.' }, 400)
  const input = await body(c)
  if (!input || input.id !== key || typeof input.name !== 'string' || typeof input.minutes !== 'number' || !Array.isArray(input.questionIds)) {
    return c.json({ error: 'Send an assessment with id, name, minutes and questionIds.' }, 400)
  }
  assessments.set(key, input)
  return c.json({ ok: true })
})

app.delete('/api/assessments/:id', (c) => {
  const key = sharedId(c.req.param('id'))
  if (!key) return c.json({ error: 'Bad assessment id.' }, 400)
  assessments.delete(key)
  return c.json({ ok: true })
})

/* MGPT live view: the candidate publishes a test session, the Admin page reads all sessions. */

const mgptSessions = new Map<string, Record<string, unknown>>()

app.put('/api/mgpt/sessions/:id', async (c) => {
  const key = sharedId(c.req.param('id'))
  if (!key) return c.json({ error: 'Bad session id.' }, 400)
  const input = await body(c)
  const session = input?.session
  if (
    !session ||
    typeof session !== 'object' ||
    (session as Record<string, unknown>).id !== key ||
    typeof (session as Record<string, unknown>).candidateName !== 'string' ||
    !Array.isArray((session as Record<string, unknown>).steps) ||
    ((session as Record<string, unknown>).steps as unknown[]).length > 20
  ) {
    return c.json({ error: 'Send an MGPT session.' }, 400)
  }
  mgptSessions.set(key, { ...(session as Record<string, unknown>), updatedAt: Date.now() })
  return c.json({ ok: true })
})

app.get('/api/mgpt/sessions', (c) => {
  const sessions = [...mgptSessions.values()].sort((a, b) => Number(b.updatedAt) - Number(a.updatedAt)).slice(0, 50)
  return c.json({ sessions })
})

/* Java tests run on the home API server with Piston. The dev Worker has no Java sandbox. */
app.post('/api/run/java', (c) => c.json({ error: 'Java runs on the home API server. Local dev has no Java runner.' }, 503))

app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404))

app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw))

export default app
