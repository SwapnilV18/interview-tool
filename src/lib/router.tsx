import { forwardRef, useSyncExternalStore } from 'react'
import type { AnchorHTMLAttributes, MouseEvent } from 'react'

/*
  A tiny History API router. `useLocation()` re-renders on navigation,
  `navigate()` pushes a URL, and `<Link>` turns same-origin clicks into
  navigations (modifier clicks and external URLs behave like normal links).
  When the app is built with a base path (VITE_BASE, for a GitHub Pages
  project site), URLs are stored under that base but the rest of the app
  keeps using plain paths like `/admin`. On GitHub Pages, 404.html stores the
  deep link and sends the browser to the base; the code below puts it back.
*/

const EVENT = 'codetrial:navigate'
const BASE = import.meta.env.BASE_URL.replace(/\/+$/, '')
const REDIRECT_KEY = 'codetrial:redirect'

export type Location = { path: string; hash: string; search: string }

function normalise(path: string) {
  const p = path.replace(/\/+$/, '')
  return p === '' ? '/' : p
}

/** Adds the app base to an app path: withBase('/admin') gives '/repo/admin'. */
export function withBase(path: string) {
  if (!path.startsWith('/')) return path
  return `${BASE}${path}` || '/'
}

/** Full address for sharing an app path, for example a candidate quiz link. */
export function absoluteUrl(path: string) {
  return window.location.origin + withBase(path)
}

function stripBase(pathname: string) {
  if (!BASE) return pathname
  if (pathname === BASE) return '/'
  return pathname.startsWith(`${BASE}/`) ? pathname.slice(BASE.length) : pathname
}

// Put a stored deep link back into the address bar before the first render.
if (typeof window !== 'undefined') {
  try {
    const saved = window.sessionStorage.getItem(REDIRECT_KEY)
    if (saved && saved.startsWith('/')) {
      window.sessionStorage.removeItem(REDIRECT_KEY)
      window.history.replaceState({}, '', withBase(saved))
    }
  } catch {
    /* storage blocked: open the home page */
  }
}

let cached: Location | null = null
function snapshot(): Location {
  const next = { path: normalise(stripBase(window.location.pathname)), hash: window.location.hash, search: window.location.search }
  if (!cached || cached.path !== next.path || cached.hash !== next.hash || cached.search !== next.search) cached = next
  return cached
}

function subscribe(cb: () => void) {
  window.addEventListener('popstate', cb)
  window.addEventListener(EVENT, cb)
  return () => {
    window.removeEventListener('popstate', cb)
    window.removeEventListener(EVENT, cb)
  }
}

export function useLocation(): Location {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

export function navigate(to: string, { replace = false }: { replace?: boolean } = {}) {
  const current = window.location
  let nextPath: string
  let nextSearch: string
  let nextHash: string
  if (to.startsWith('#')) {
    nextPath = current.pathname
    nextSearch = current.search
    nextHash = to
  } else {
    const url = new URL(to, `${current.origin}/`)
    nextPath = withBase(url.pathname)
    nextSearch = url.search
    nextHash = url.hash
  }
  const same = nextPath === current.pathname && nextSearch === current.search
  if (same && nextHash === current.hash) {
    // Same URL: just re-run the scroll (e.g. clicking the active nav link).
    window.dispatchEvent(new CustomEvent(EVENT, { detail: { scroll: true } }))
    scrollToHash(nextHash, true)
    return
  }
  window.history[replace ? 'replaceState' : 'pushState']({}, '', nextPath + nextSearch + nextHash)
  window.dispatchEvent(new Event(EVENT))
}

export function scrollToHash(hash: string, smooth = true) {
  if (!hash) {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
    return
  }
  const el = document.getElementById(decodeURIComponent(hash.slice(1)))
  if (!el) return
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ behavior: smooth && !reduce ? 'smooth' : ('instant' as ScrollBehavior), block: 'start' })
}

/** Match `/blog/:slug`-style patterns. Returns params or null. */
export function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean)
  const b = path.split('/').filter(Boolean)
  if (a.length !== b.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i])
    else if (a[i] !== b[i]) return null
  }
  return params
}

/** True when `href` points at the current page (ignoring the hash). */
export function isCurrent(href: string, path: string, { exact = false } = {}) {
  const target = normalise(href.split('#')[0].split('?')[0] || path)
  if (exact || target === '/') return target === path
  return path === target || path.startsWith(target + '/')
}

export type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }

export const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link({ href, onClick, target, ...rest }, ref) {
  const internal = href.startsWith('/') || href.startsWith('#')
  const shown = href.startsWith('/') ? withBase(href) : href
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (e.defaultPrevented || !internal || target === '_blank') return
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    navigate(href)
  }
  return <a ref={ref} href={shown} target={target} onClick={handle} {...rest} />
})
