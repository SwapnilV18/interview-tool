import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { LogIn } from 'lucide-react'

import { API_BASE, adminHeaders, apiUrl, readAdminLogin, saveAdminLogin } from '../lib/apiConfig'
import type { AdminLogin } from '../lib/apiConfig'
import { Button } from './Button'
import { Card } from './Card'
import { Container } from './Container'
import { Input } from './Field'

/** Asks the API server whether the login is right. Resolves to an error message, or '' when it is. */
async function check(login: AdminLogin): Promise<string> {
  try {
    const res = await fetch(apiUrl('/api/admin/check'), { headers: adminHeaders(login) })
    if (res.ok) return ''
    const data = (await res.json().catch(() => ({}))) as { error?: string }
    return data.error ?? `Sign-in failed (${res.status}).`
  } catch {
    return 'Could not reach the server. Try again.'
  }
}

/**
 * Keeps the admin pages behind a username and password. Candidate links do not
 * pass through here. Without VITE_API_URL (local dev) there is no server to
 * ask, so the pages stay open.
 */
export function AdminGate({ children }: { children: ReactNode }) {
  const [signedIn, setSignedIn] = useState(() => !API_BASE || !!readAdminLogin())
  const [user, setUser] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // A saved login can stop working when the password changes on the server.
  useEffect(() => {
    const saved = readAdminLogin()
    if (!API_BASE || !saved) return
    void check(saved).then((message) => {
      if (!message) return
      saveAdminLogin(null)
      setError(message)
      setSignedIn(false)
    })
  }, [])

  if (signedIn) return <>{children}</>

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const login = { user: user.trim(), password }
    if (!login.user || !login.password) return setError('Enter your username and password.')
    setBusy(true)
    const message = await check(login)
    setBusy(false)
    if (message) return setError(message)
    saveAdminLogin(login)
    setError('')
    setSignedIn(true)
  }

  return (
    <Container className="py-16">
      <Card className="mx-auto max-w-[420px] p-6">
        <h1 className="text-[22px] font-medium">Admin sign-in</h1>
        <p className="mt-1 text-[14px] text-muted">This page is for interviewers. Candidates use the link they were sent.</p>
        <form onSubmit={submit} noValidate className="mt-5 grid gap-4">
          <Input label="Username" autoComplete="username" value={user} onChange={(e) => setUser(e.target.value)} />
          <Input label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={error} />
          <Button type="submit" size="lg" disabled={busy} icon={<LogIn className="size-4" />}>
            Sign in
          </Button>
        </form>
      </Card>
    </Container>
  )
}
