import { lazy, Suspense, useEffect, useRef } from 'react'
import type { ComponentType, ReactNode } from 'react'

import { AdminGate } from './components/AdminGate'
import { ToastProvider } from './components/Toast'
import { WorkspaceBar } from './components/WorkspaceBar'
import { BRAND } from './content'
import { match, scrollToHash, useLocation } from './lib/router'
import { Home } from './pages/Home'
import { NotFound } from './pages/NotFound'

// Inner pages load on demand so the first page ships alone.
const page = <K extends string>(load: () => Promise<Record<K, ComponentType<never>>>, name: K) => lazy(() => load().then((m) => ({ default: m[name] as ComponentType<Record<string, string>> })))
const Demo = page(() => import('./pages/Demo'), 'Demo')
const Reports = page(() => import('./pages/Reports'), 'Reports')
const Report = page(() => import('./pages/Report'), 'Report')
const Library = page(() => import('./pages/Library'), 'Library')
const Assessments = page(() => import('./pages/Assessments'), 'Assessments')
const Admin = page(() => import('./pages/Admin'), 'Admin')
const Quiz = page(() => import('./pages/Quiz'), 'Quiz')
const AssessmentQuiz = page(() => import('./pages/AssessmentQuiz'), 'AssessmentQuiz')
const Mgpt = page(() => import('./pages/Mgpt'), 'Mgpt')

/*
  The route table. `layout` picks the frame: the tool (the top bar) or bare
  (the candidate pages bring their own chrome).
*/
type Route = { path: string; title: (p: Record<string, string>) => string; layout: 'app' | 'bare'; render: (p: Record<string, string>) => ReactNode }

const routes: Route[] = [
  { path: '/', title: () => '', layout: 'app', render: () => <Home /> },
  { path: '/demo', title: () => 'Sample challenge', layout: 'bare', render: () => <Demo /> },
  { path: '/reports', title: () => 'Candidates', layout: 'app', render: () => <Reports /> },
  { path: '/reports/:id', title: () => 'Candidate report', layout: 'app', render: (p) => <Report id={p.id!} /> },
  { path: '/library', title: () => 'Question library', layout: 'app', render: () => <Library /> },
  { path: '/assessments', title: () => 'Code tests', layout: 'app', render: () => <Assessments /> },
  { path: '/mgpt', title: () => 'MGPT test', layout: 'app', render: () => <Mgpt /> },
  { path: '/mgpt/:id', title: () => 'MGPT test', layout: 'bare', render: (p) => <Mgpt id={p.id!} /> },
  { path: '/admin', title: () => 'Questionnaire admin', layout: 'app', render: () => <Admin /> },
  { path: '/quiz/:id', title: () => 'Questionnaire', layout: 'bare', render: (p) => <Quiz id={p.id!} /> },
  { path: '/assessment/:id', title: () => 'Code test', layout: 'bare', render: (p) => <AssessmentQuiz id={p.id!} /> },
]

const Blank = () => <div className="min-h-screen" aria-busy="true" />

export function App() {
  const { path, hash } = useLocation()
  let params: Record<string, string> = {}
  const hit = routes.find((r) => {
    const m = match(r.path, path)
    if (m) params = m
    return !!m
  })
  const main = useRef<HTMLElement>(null)
  const last = useRef<string | null>(null)
  const title = hit ? hit.title(params) : 'Page not found'

  useEffect(() => {
    document.title = title ? `${title} | ${BRAND.name}` : `${BRAND.name}: ${BRAND.tagline}`
  }, [title])

  // On navigation: jump to the hash target (once the lazy page renders) or the
  // top, and move focus to <main> so screen readers announce the new page.
  useEffect(() => {
    // A ref of the last path (not a first-run flag) so StrictMode's double effect does not steal focus on load.
    const key = path + hash
    const isFirst = last.current === null || last.current === key
    last.current = key
    let raf = 0
    let tries = 0
    const run = () => {
      const target = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null
      if (hash && !target && tries++ < 120) {
        raf = requestAnimationFrame(run)
        return
      }
      scrollToHash(hash, !isFirst)
      if (!isFirst && !hash) (main.current ?? document.getElementById('main'))?.focus({ preventScroll: true })
    }
    run()
    return () => cancelAnimationFrame(raf)
  }, [path, hash])

  let body: ReactNode
  if (hit?.layout === 'bare') {
    body = <Suspense fallback={<Blank />}>{hit.render(params)}</Suspense>
  } else {
    body = (
      <>
        <a href="#main" className="sr-only z-50 rounded-lg bg-brand px-4 py-2 text-on-brand focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
          Skip to content
        </a>
        <WorkspaceBar />
        <main id="main" ref={main} tabIndex={-1} className="min-h-[60vh] outline-none">
          {hit ? (
            <AdminGate>
              <Suspense fallback={<Blank />}>{hit.render(params)}</Suspense>
            </AdminGate>
          ) : (
            <NotFound />
          )}
        </main>
      </>
    )
  }

  return <ToastProvider>{body}</ToastProvider>
}
