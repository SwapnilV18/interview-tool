/*
  Backend settings.

  By default the app calls /api/... on the same origin (the Cloudflare Worker
  in local dev). For GitHub Pages, set VITE_API_URL to the home API server
  address and VITE_ADMIN_KEY to the same value as ADMIN_KEY on that server.
  See .env.example.
*/
export const API_BASE = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')
const ADMIN_KEY = (import.meta.env.VITE_ADMIN_KEY ?? '').trim()

export const apiUrl = (path: string) => `${API_BASE}${path}`

/** Headers for a JSON write. Adds the admin key when one is set. */
export function apiHeaders(hasBody: boolean): Record<string, string> {
  const headers: Record<string, string> = {}
  if (hasBody) headers['content-type'] = 'application/json'
  if (ADMIN_KEY) headers['x-admin-key'] = ADMIN_KEY
  return headers
}
