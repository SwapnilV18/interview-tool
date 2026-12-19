import { apiHeaders, apiUrl } from './apiConfig'
import type { RunResult, TestResult } from './runner'

/*
  Java test runs go to the home API server (POST /api/run/java). The server
  wraps the code with its own test harness and runs it in Piston, a Java 15
  sandbox in Docker. No Java runs in the browser.
*/

type RawResult = { id: string; label: string; pass: boolean; got?: string; expected?: string; error?: string; ms?: number }
type RawReply = { results?: RawResult[]; logs?: string[]; error?: string; timedOut?: boolean; ms?: number }

export async function runJavaQuestion(questionId: string, code: string): Promise<RunResult> {
  let res: Response
  try {
    res = await fetch(apiUrl('/api/run/java'), {
      method: 'POST',
      headers: apiHeaders(true),
      body: JSON.stringify({ questionId, code }),
    })
  } catch {
    return { results: [], logs: [], error: 'Could not reach the server. Check your connection and try again.', ms: 0 }
  }
  const data = (await res.json().catch(() => ({}))) as RawReply
  if (!res.ok) {
    return { results: [], logs: [], error: typeof data.error === 'string' ? data.error : `The test run failed (${res.status}).`, ms: 0 }
  }
  const results: TestResult[] = (data.results ?? []).map((r) => ({
    id: r.id,
    label: r.label,
    hidden: false,
    pass: !!r.pass,
    got: r.got,
    expected: r.expected ?? '',
    error: r.error,
    ms: r.ms ?? 0,
  }))
  return { results, logs: data.logs ?? [], error: data.error, timedOut: data.timedOut, ms: data.ms ?? 0 }
}
