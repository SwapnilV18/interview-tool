import { ArrowRight, BrainCircuit, ClipboardList, LibraryBig, Settings, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { Card } from '../components/Card'
import { Container } from '../components/Container'
import { Link } from '../lib/router'

const LINKS: { label: string; href: string; icon: LucideIcon; description: string }[] = [
  { label: 'Admin', href: '/admin', icon: Settings, description: 'Build a timed objective questionnaire from topics and subtopics, then share the candidate link.' },
  { label: 'Code tests', href: '/assessments', icon: ClipboardList, description: 'Build a code test from library questions and share a link with the candidate.' },
  { label: 'MGPT test', href: '/mgpt', icon: BrainCircuit, description: 'Machine Graded Performance Test. It starts easy and gets harder after each right answer.' },
  { label: 'Question library', href: '/library', icon: LibraryBig, description: 'Browse the question bank and add questions to your code test draft.' },
  { label: 'Candidates', href: '/reports', icon: Users, description: 'Read candidate reports, scores and notes.' },
]

/** Simple first page: the name of the tool and links to every page. */
export function Home() {
  return (
    <Container wide className="py-12">
      <h1 className="text-[44px] leading-[1.02] font-bold tracking-[-0.045em]">Interview Tool</h1>
      <p className="mt-2 max-w-[640px] text-[16px] leading-relaxed text-muted">Pick a page to start.</p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {LINKS.map((item) => (
          <Link key={item.href} href={item.href} className="group rounded-[16px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text">
            <Card className="flex h-full items-start gap-4 p-6 transition-colors group-hover:bg-surface-2">
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-brand/12 text-brand-text">
                <item.icon className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-[18px] font-medium text-fg">
                  {item.label}
                  <ArrowRight aria-hidden className="size-4 text-faint transition-transform group-hover:translate-x-0.5" />
                </span>
                <span className="mt-1 block text-[14px] leading-relaxed text-muted">{item.description}</span>
              </span>
            </Card>
          </Link>
        ))}
      </div>
    </Container>
  )
}
