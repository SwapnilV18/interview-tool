import { createHash } from 'node:crypto'

/*
  Helpers for the question bank in Postgres: ask an AI model for a difficulty
  rank (1 = easiest, 7 = hardest), make a stable id for a question, and write
  the bank as a CSV that the Admin page can upload again on another machine.
*/

export const RANK_RUBRIC = `You rank multiple-choice interview questions by difficulty, from 1 (easiest) to 7 (hardest).

Use this scale:
1 = Easiest: basic fact or definition.
2 = Very easy: one simple concept, direct recall.
3 = Easy: simple use of a concept, one small step.
4 = Medium: compare two concepts, or apply a concept to a common case.
5 = Hard: edge cases, trade-offs, or "why does this happen".
6 = Very hard: subtle behaviour, internals, or multi-step reasoning.
7 = Expert: deep internals or tricky edge cases that need expert knowledge.

Judge only the question asked and its choices. Do not use the topic name.
Answer with JSON only, in this shape: {"ranks":[{"i":1,"rank":4}]}
Give one whole number from 1 to 7 for every question number i in the input.`

export const RANK_BATCH_SIZE = 20
/** Tries per batch. A rate limit (429), a server error or a bad reply is tried again with a short wait. */
export const RANK_ATTEMPTS = 3
export const QUESTIONS_CSV_HEADER = 'Topic,Question,Choice 1,Choice 2,Choice 3,Choice 4,Right answer,Rank'

export class RankError extends Error {}

/** Same question (same topic, subtopic and text) always gets the same id, so a new upload updates the row. */
export function questionRowId(topic, subtopic, prompt) {
  const key = `${topic}\u0000${subtopic}\u0000${prompt}`.toLowerCase()
  return `q-${createHash('sha256').update(key).digest('hex').slice(0, 16)}`
}

function parseRanks(content, count) {
  let text = String(content ?? '').trim()
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced) text = fenced[1].trim()
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new RankError('The AI reply was not valid JSON.')
  }
  const list = Array.isArray(data) ? data : data?.ranks
  if (!Array.isArray(list)) throw new RankError('The AI reply had no ranks list.')
  const out = new Array(count).fill(0)
  for (const item of list) {
    const i = Number(item?.i)
    const rank = Number(item?.rank)
    if (Number.isInteger(i) && i >= 1 && i <= count && Number.isInteger(rank) && rank >= 1 && rank <= 7) out[i - 1] = rank
  }
  if (out.some((r) => r === 0)) throw new RankError('The AI reply did not rank every question.')
  return out
}

async function callModel(fetchImpl, { apiKey, apiUrl, model }, questions) {
  const input = questions.map((q, i) => ({ i: i + 1, question: q.prompt, choices: q.options, rightAnswer: q.options[q.answer] }))
  const res = await fetchImpl(apiUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: RANK_RUBRIC },
        { role: 'user', content: JSON.stringify(input) },
      ],
    }),
  })
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200)
    const err = new RankError(`The AI service answered ${res.status}${detail ? `: ${detail}` : '.'}`)
    err.status = res.status
    const retryAfter = Number(res.headers.get('retry-after'))
    if (Number.isFinite(retryAfter) && retryAfter > 0) err.retryAfterMs = retryAfter * 1000
    throw err
  }
  const data = await res.json().catch(() => null)
  return parseRanks(data?.choices?.[0]?.message?.content, questions.length)
}

/**
 * Ranks every question with the AI model, in batches of RANK_BATCH_SIZE.
 * Returns the ranks in the same order. A rate limit, a server error or a bad
 * reply is tried again, up to RANK_ATTEMPTS times, with a short wait.
 */
export async function rankQuestions(questions, { apiKey, apiUrl, model, fetchImpl = fetch, retryDelayMs = 2000 }) {
  const ranks = []
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  for (let start = 0; start < questions.length; start += RANK_BATCH_SIZE) {
    const batch = questions.slice(start, start + RANK_BATCH_SIZE)
    let lastErr = null
    for (let attempt = 1; attempt <= RANK_ATTEMPTS; attempt++) {
      try {
        ranks.push(...(await callModel(fetchImpl, { apiKey, apiUrl, model }, batch)))
        lastErr = null
        break
      } catch (err) {
        lastErr = err
        const status = err?.status
        const retryable = status === undefined || status === 429 || status >= 500
        if (attempt === RANK_ATTEMPTS || !retryable) break
        const wait = Math.min(err?.retryAfterMs ?? retryDelayMs * attempt, 15000)
        await sleep(wait)
      }
    }
    if (lastErr) throw lastErr
  }
  return ranks
}

const csvCell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`

/** Writes the question bank in the same 8-column format that the Admin CSV import reads. */
export function questionsToCsv(rows) {
  const lines = [QUESTIONS_CSV_HEADER]
  for (const q of rows) {
    const sub = String(q.subtopic ?? '').trim()
    const topic = sub && sub.toLowerCase() !== 'general' ? `${q.topic} > ${sub}` : String(q.topic)
    const options = [0, 1, 2, 3].map((i) => q.options?.[i] ?? '')
    const answer = Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 3 ? String.fromCharCode(65 + q.answer) : ''
    lines.push([csvCell(topic), csvCell(q.prompt), ...options.map(csvCell), answer, String(q.rank ?? '')].join(','))
  }
  return lines.join('\n') + '\n'
}
