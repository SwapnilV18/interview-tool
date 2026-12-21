/*
  Backend settings.

  By default the app calls /api/... on the same origin (the Cloudflare Worker
  in local dev). For GitHub Pages, set VITE_API_URL to the home API server
  address. See .env.example.

  The admin username and password are never part of the build. The admin types
  them on the sign-in screen and they stay in this browser tab only.
*/
export const API_BASE = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')

export const apiUrl = (path: string) => `${API_BASE}${path}`

const LOGIN_KEY = 'codetrial:admin-login'

export type AdminLogin = { user: string; password: string }

export function readAdminLogin(): AdminLogin | null {
  try {
    return JSON.parse(window.sessionStorage.getItem(LOGIN_KEY) ?? 'null') as AdminLogin | null
  } catch {
    return null
  }
}

export function saveAdminLogin(login: AdminLogin | null) {
  if (login) window.sessionStorage.setItem(LOGIN_KEY, JSON.stringify(login))
  else window.sessionStorage.removeItem(LOGIN_KEY)
}

export const adminHeaders = ({ user, password }: AdminLogin): Record<string, string> => ({ 'x-admin-user': user, 'x-admin-key': password })

/** Headers for an API call. Adds the admin login when the admin is signed in. */
export function apiHeaders(hasBody: boolean): Record<string, string> {
  const login = readAdminLogin()
  const headers: Record<string, string> = login ? adminHeaders(login) : {}
  if (hasBody) headers['content-type'] = 'application/json'
  return headers
}
