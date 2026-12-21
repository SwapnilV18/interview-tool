import { useState } from 'react'
import { BrainCircuit, ClipboardList, LibraryBig, LogOut, RotateCcw, Settings, Users } from 'lucide-react'

import { BRAND } from '../content'
import { readAdminLogin, saveAdminLogin } from '../lib/apiConfig'
import { cx } from '../lib/cx'
import { isCurrent, Link, useLocation } from '../lib/router'
import { resetDemo } from '../lib/store'
import { Button } from './Button'
import { Container } from './Container'
import { LogoMark } from './Logo'
import { Modal } from './Modal'
import { useToast } from './Toast'

const TABS = [
  { label: 'Admin', href: '/admin', icon: Settings },
  { label: 'Code tests', href: '/assessments', icon: ClipboardList },
  { label: 'MGPT test', href: '/mgpt', icon: BrainCircuit },
  { label: 'Question library', href: '/library', icon: LibraryBig },
  { label: 'Candidates', href: '/reports', icon: Users },
]

/** The app's top bar: brand link home, page links and the reset action. */
export function WorkspaceBar() {
  const { path } = useLocation()
  const [confirm, setConfirm] = useState(false)
  const toast = useToast()
  return (
    <div className="border-b border-black/7 bg-white/90">
      <Container wide className="flex items-center gap-2 overflow-x-auto py-2">
        <Link href="/" className="mr-3 inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg text-[17px] font-semibold tracking-[-0.01em] text-fg">
          <LogoMark className="size-6" />
          {BRAND.name}
        </Link>
        <nav aria-label="Workspace" className="flex gap-1">
          {TABS.map((t) => {
            const on = isCurrent(t.href, path)
            return (
              <Link key={t.href} href={t.href} aria-current={on ? 'page' : undefined} className={cx('inline-flex h-10 shrink-0 items-center gap-2 rounded-[10px] px-3 text-[14.5px] transition-colors', on ? 'bg-black/8 text-fg' : 'text-muted hover:bg-black/5 hover:text-fg')}>
                <t.icon aria-hidden className={cx('size-4', on && 'text-brand-text')} />
                {t.label}
              </Link>
            )
          })}
        </nav>
        <Button variant="ghost" size="sm" className="ml-auto" icon={<RotateCcw className="size-3.5" />} onClick={() => setConfirm(true)}>
          Reset demo data
        </Button>
        {readAdminLogin() && (
          <Button
            variant="ghost"
            size="sm"
            icon={<LogOut className="size-3.5" />}
            onClick={() => {
              saveAdminLogin(null)
              window.location.reload()
            }}
          >
            Sign out
          </Button>
        )}
      </Container>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Reset demo data?" description="Removes your submitted attempts, review notes, saved code tests, questionnaires and custom topics from this browser. The sample candidates stay.">
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              resetDemo()
              setConfirm(false)
              toast('Demo data reset.')
            }}
          >
            Reset
          </Button>
        </div>
      </Modal>
    </div>
  )
}
