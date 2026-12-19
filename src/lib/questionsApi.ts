import { apiHeaders, apiUrl } from './apiConfig'
import type { CsvQuestionRow } from './questionCsv'

/*
  Question bank routes on the home API server.
  - Import: rows without a rank go to the AI model on the server; it ranks them
    from 1 to 7 and saves every row in Postgres.
  - Export: all rows in Postgres as an 8-column CSV (with Rank), to move the
    bank to another machine.
*/

export type RemoteQuestion = {
  id: string
  topicName: string
  subtopic: string
  prompt: string
  options: string[]
  answer: number
  explanation: string
  rank: number
  rankedBy?: string
}

export class QuestionsApiError extends Error {
  constructor(
    message: string,
    public status = 0,
    /** Questions saved to the database before this error. */
    public saved = 0,
    /** True when the server or route is not there (local dev, offline). */
    public offline = false,
  ) {
    super(message)
  }
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    const v = await res.json()
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** Small batches keep each request short, so the tunnel and browser timeouts do not hit. */
const CHUNK = 40

/**
 * Sends the CSV rows to the server in chunks of 40. The server ranks the rows
 * that have no rank with AI and saves them in the database. Throws
 * QuestionsApiError with the saved count when a chunk fails.
 */
export async function importRemoteQuestions(rows: CsvQuestionRow[], onProgress?: (done: number, total: number) => void): Promise<{ questions: RemoteQuestion[]; ranked: number }> {
  const saved: RemoteQuestion[] = []
  let ranked = 0
  for (let start = 0; start < rows.length; start += CHUNK) {
    const chunk = rows.slice(start, start + CHUNK)
    let res: Response
    try {
      res = await fetch(apiUrl('/api/questions/import'), {
        method: 'POST',
        headers: apiHeaders(true),
        body: JSON.stringify({
          questions: chunk.map((r) => ({
            topicName: r.topicName,
            subtopic: r.subtopic,
            prompt: r.prompt,
            options: r.options,
            answer: r.answer,
            explanation: r.explanation,
            rank: r.hasRank ? r.rank : null,
          })),
        }),
      })
    } catch {
      throw new QuestionsApiError('Could not reach the server.', 0, saved.length, true)
    }
    if (res.status === 404) throw new QuestionsApiError('The server has no question import route.', 404, saved.length, true)
    const data = await readJson(res)
    if (!res.ok) {
      const base = typeof data.error === 'string' ? data.error : `Import failed (${res.status}).`
      throw new QuestionsApiError(saved.length ? `${base} ${saved.length} of ${rows.length} questions were already saved.` : base, res.status, saved.length, false)
    }
    const list = Array.isArray(data.questions) ? (data.questions as RemoteQuestion[]) : []
    saved.push(...list)
    ranked += Number(data.ranked) || 0
    onProgress?.(saved.length, rows.length)
  }
  return { questions: saved, ranked }
}

/** Questions saved in the database, or null when the server is not reachable. */
export async function fetchRemoteQuestions(): Promise<RemoteQuestion[] | null> {
  try {
    const res = await fetch(apiUrl('/api/questions'))
    if (!res.ok) return null
    const data = await readJson(res)
    return Array.isArray(data.questions) ? (data.questions as RemoteQuestion[]) : null
  } catch {
    return null
  }
}

/** The whole question bank from the database as CSV text. */
export async function exportRemoteQuestionsCsv(): Promise<string> {
  let res: Response
  try {
    res = await fetch(apiUrl('/api/questions/export'), { headers: apiHeaders(false) })
  } catch {
    throw new QuestionsApiError('Could not reach the server. Check your connection and try again.', 0, 0, true)
  }
  if (res.status === 404) throw new QuestionsApiError('The server has no question bank export route. Check VITE_API_URL.', 404, 0, true)
  if (!res.ok) {
    const data = await readJson(res)
    throw new QuestionsApiError(typeof data.error === 'string' ? data.error : `Export failed (${res.status}).`, res.status)
  }
  return res.text()
}
