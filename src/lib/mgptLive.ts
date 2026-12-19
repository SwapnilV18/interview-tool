import { apiHeaders, apiUrl } from './apiConfig'
import type { MgptSession } from './mgpt'

/*
  MGPT live view. The candidate's browser sends the test session to the API
  server after each answer. The Admin page reads all sessions every 2 seconds,
  so the interviewer can watch a candidate take the test. The candidate never
  sees this data; the difficulty rank is shown on the viewer side only.
*/

export type LiveMgptSession = MgptSession & { updatedAt: number }

/* One send at a time, newest first: fast answers never reach the server out of order. */
let latestTicket = 0
let chain: Promise<boolean> = Promise.resolve(true)

async function sendSession(session: MgptSession): Promise<boolean> {
  try {
    const res = await fetch(apiUrl(`/api/mgpt/sessions/${session.id}`), {
      method: 'PUT',
      headers: apiHeaders(true),
      body: JSON.stringify({ session }),
    })
    return res.ok
  } catch {
    return false
  }
}

/** Sends one session to the server. Returns false when the server cannot be reached. */
export function publishMgptSession(session: MgptSession): Promise<boolean> {
  const ticket = ++latestTicket
  chain = chain.then(() => (ticket === latestTicket ? sendSession(session) : false))
  return chain
}

/** Reads the live sessions. Returns null when the server cannot be reached. */
export async function fetchLiveMgptSessions(): Promise<LiveMgptSession[] | null> {
  try {
    const res = await fetch(apiUrl('/api/mgpt/sessions'), { headers: apiHeaders(false) })
    if (!res.ok) return null
    const data = (await res.json()) as { sessions?: LiveMgptSession[] }
    return Array.isArray(data.sessions) ? data.sessions : []
  } catch {
    return null
  }
}
