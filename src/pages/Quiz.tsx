import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, CircleAlert, Clock, ListChecks, Play, Send, Timer } from 'lucide-react'

import { Badge } from '../components/Badge'
import { Button, ButtonLink } from '../components/Button'
import { Card } from '../components/Card'
import { Container } from '../components/Container'
import { Input } from '../components/Field'
import { LogoMark } from '../components/Logo'
import { Modal } from '../components/Modal'
import { QuestionText } from '../components/QuestionText'
import { useToast } from '../components/Toast'
import { cx } from '../lib/cx'
import { formatClock, plural } from '../lib/format'
import {
  LETTERS,
  answerQuizQuestion,
  setQuizCurrent,
  startQuizSession,
  submitQuizSession,
  useQuestionnaireSync,
  useQuestionnaires,
  useQuizSessions,
} from '../lib/questionnaires'
import type { Questionnaire, QuizSession } from '../lib/questionnaires'
import { Link } from '../lib/router'

/** Candidate questionnaire: enter a name, answer before the timer ends, then see your answers. */
export function Quiz({ id }: { id: string }) {
  const [saved] = useQuestionnaires()
  const [sessions] = useQuizSessions()
  const now = useNow()
  const synced = useQuestionnaireSync(id)
  const q = saved.find((x) => x.id === id)
  const session = sessions[id]

  // The paper submits automatically when the time runs out.
  useEffect(() => {
    if (!q || !session || session.submittedAt) return
    if (now - session.startedAt >= q.minutes * 60 * 1000) submitQuizSession(id)
  }, [now, q, session, id])

  if (!q && !synced) {
    return (
      <QuizFrame
        right={
          <ButtonLink href="/" variant="ghost" size="sm" className="ml-auto" icon={<ArrowLeft className="size-4" />}>
            Back to home
          </ButtonLink>
        }
      >
        <div className="flex flex-1 items-center justify-center px-4 py-20" role="status" aria-live="polite">
          <p className="text-[15px] text-muted">Loading questionnaire…</p>
        </div>
      </QuizFrame>
    )
  }

  if (!q) {
    return (
      <QuizFrame
        right={
          <ButtonLink href="/" variant="ghost" size="sm" className="ml-auto" icon={<ArrowLeft className="size-4" />}>
            Back to home
          </ButtonLink>
        }
      >
        <div className="flex flex-1 items-center justify-center px-4 py-20">
          <div className="max-w-lg text-center">
            <div className="mx-auto grid size-12 place-items-center rounded-[14px] bg-danger/10 text-danger">
              <CircleAlert aria-hidden className="size-5" />
            </div>
            <h1 className="mt-4 text-[28px] leading-tight font-normal tracking-[-0.02em]">Questionnaire not found</h1>
            <p className="mt-2 text-[15px] leading-relaxed text-muted">This link is invalid, or the questionnaire was deleted, or the server was restarted after it was made. Ask the interviewer for a new link, or reload the page while the Admin page is open.</p>
            <ButtonLink href="/" variant="secondary" className="mt-6" icon={<ArrowLeft className="size-4" />}>
              Back to home
            </ButtonLink>
          </div>
        </div>
      </QuizFrame>
    )
  }

  if (!session) return <Intro q={q} onStart={(name) => startQuizSession(id, name)} />

  if (session.submittedAt) {
    return (
      <QuizFrame
        right={
          <>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-medium">{q.title}</p>
              <p className="truncate text-[12.5px] text-muted">{session.candidateName}</p>
            </div>
            <Badge tone="brand" dot>
              Submitted
            </Badge>
          </>
        }
      >
        <Result q={q} session={session} />
      </QuizFrame>
    )
  }

  const left = q.minutes * 60 - (now - session.startedAt) / 1000
  return <Active q={q} session={session} left={left} />
}

function QuizFrame({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-black/7 bg-white/90 px-3 backdrop-blur-xl sm:px-4">
        <Link href="/" aria-label="Interview Tool home" className="grid size-10 shrink-0 place-items-center rounded-lg">
          <LogoMark />
        </Link>
        {right}
      </header>
      <main id="main" tabIndex={-1} className="flex min-h-0 flex-1 flex-col outline-none">
        {children}
      </main>
    </div>
  )
}

function Intro({ q, onStart }: { q: Questionnaire; onStart: (name: string) => void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const topicNames = [...new Set(q.questions.map((question) => question.topic))]
  const rules = [
    'The timer starts when you begin.',
    'Each question has one correct option. You can change an answer before you submit.',
    'Your answers save in this browser, so a reload is safe.',
    'The paper submits automatically when the time runs out.',
  ]

  const start = (e: FormEvent) => {
    e.preventDefault()
    const clean = name.trim()
    if (clean.length < 2) return setError('Enter your name to start.')
    if (clean.length > 50) return setError('Keep your name under 50 characters.')
    setError('')
    onStart(clean)
  }

  return (
    <QuizFrame
      right={
        <ButtonLink href="/" variant="ghost" size="sm" className="ml-auto" icon={<ArrowLeft className="size-4" />}>
          Back to home
        </ButtonLink>
      }
    >
      <div className="relative isolate flex-1">
        <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_60%_60%_at_50%_0%,#0c302c,transparent_75%)]" />
        <div className="mx-auto grid max-w-[1080px] gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1fr)_430px] lg:py-20">
          <div>
            <p className="text-[14px] font-medium text-brand-text">Questionnaire</p>
            <h1 className="mt-3 text-balance text-[36px] leading-[1.06] font-normal tracking-[-0.03em] text-stage sm:text-[50px]">{q.title}</h1>
            <p className="mt-4 max-w-[560px] text-[17px] leading-relaxed text-muted">Answer {plural(q.questions.length, 'objective question')} in {q.minutes} minutes.</p>
            <div className="mt-6 flex flex-wrap gap-2">
              {topicNames.map((topic) => (
                <Badge key={topic} tone="brand">
                  {topic}
                </Badge>
              ))}
            </div>
            <ul className="mt-8 grid gap-3">
              {rules.map((rule) => (
                <li key={rule} className="flex items-start gap-3 text-[15.5px]">
                  <span aria-hidden className="round mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-brand/15 text-brand-text">
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                  {rule}
                </li>
              ))}
            </ul>
          </div>

          <Card className="p-6 sm:p-7">
            <h2 className="text-[20px] font-medium">Ready to start?</h2>
            <p className="mt-1.5 text-[14px] text-muted">Enter your name to start.</p>
            <form onSubmit={start} noValidate className="mt-5 grid gap-5">
              <Input label="Your name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={error} maxLength={50} placeholder="e.g. Priya Sharma" />
              <div className="grid grid-cols-2 gap-3 text-[13.5px]">
                <div className="rounded-[12px] bg-surface-2 p-3.5 ring-1 ring-inset ring-line">
                  <Clock aria-hidden className="size-4 text-brand-text" />
                  <p className="mt-2 text-muted">Time limit</p>
                  <p className="mt-0.5 text-[15px] font-medium text-fg">{q.minutes} minutes</p>
                </div>
                <div className="rounded-[12px] bg-surface-2 p-3.5 ring-1 ring-inset ring-line">
                  <ListChecks aria-hidden className="size-4 text-brand-text" />
                  <p className="mt-2 text-muted">Questions</p>
                  <p className="mt-0.5 text-[15px] font-medium text-fg">{plural(q.questions.length, 'objective question')}</p>
                </div>
              </div>
              <Button type="submit" size="lg" className="w-full" icon={<Play className="size-4" />}>
                Start questionnaire
              </Button>
            </form>
          </Card>
        </div>
      </div>
    </QuizFrame>
  )
}

function Active({ q, session, left }: { q: Questionnaire; session: QuizSession; left: number }) {
  const toast = useToast()
  const [confirm, setConfirm] = useState(false)
  const total = q.questions.length
  const currentIndex = Math.max(0, Math.min(session.current, total - 1))
  const question = q.questions[currentIndex]!
  const chosen = session.answers[question.id]
  const answered = q.questions.filter((x) => session.answers[x.id] !== undefined).length
  const unanswered = total - answered

  const submit = () => {
    submitQuizSession(q.id)
    setConfirm(false)
    toast('Submitted. Your answers are saved.')
  }

  const header = (
    <>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium">{q.title}</p>
        <p className="hidden truncate text-[12.5px] text-muted sm:block">{session.candidateName}</p>
      </div>
      <span
        role="timer"
        aria-label={`Time left: ${formatClock(left)}`}
        className={cx(
          'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] px-2.5 font-mono text-[14px] tabular-nums ring-1 ring-inset',
          left <= 0 ? 'bg-danger/10 text-danger ring-danger/30' : left < 300 ? 'text-amber ring-amber/30' : 'text-fg ring-line-strong',
        )}
      >
        <Timer aria-hidden className="size-3.5" />
        {left <= 0 ? 'Time is up' : formatClock(left)}
      </span>
      <Button size="sm" onClick={() => setConfirm(true)} icon={<Send className="size-3.5" />}>
        Submit
      </Button>
    </>
  )

  return (
    <QuizFrame right={header}>
      <Container className="py-6 sm:py-8">
        <Card className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13.5px] font-medium text-brand-text">
              Question {currentIndex + 1} of {total}
            </p>
            <p className="text-[13px] text-muted">
              {answered} of {total} answered
            </p>
          </div>
          <div className="round mt-2.5 h-1.5 overflow-hidden rounded-full bg-black/7" role="progressbar" aria-label="Questions answered" aria-valuemin={0} aria-valuemax={total} aria-valuenow={answered}>
            <div className="round h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${total ? (answered / total) * 100 : 0}%` }} />
          </div>

          <div className="scrollbar-thin mt-4 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Jump to question">
            {q.questions.map((item, index) => {
              const isCurrent = index === currentIndex
              const isAnswered = session.answers[item.id] !== undefined
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setQuizCurrent(q.id, index)}
                  aria-label={`Question ${index + 1}${isAnswered ? ', answered' : ''}`}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={cx(
                    'grid size-9 flex-none place-items-center rounded-[10px] text-[13px] font-medium tabular-nums ring-1 ring-inset transition-colors',
                    isCurrent ? 'bg-brand text-on-brand ring-brand' : isAnswered ? 'bg-brand/12 text-brand-text ring-brand/35' : 'bg-surface-2 text-muted ring-line hover:text-fg',
                  )}
                >
                  {index + 1}
                </button>
              )
            })}
          </div>

          <fieldset className="mt-5 grid gap-2.5">
            <legend className="sr-only">
              Question {currentIndex + 1}: {question.prompt}
            </legend>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="brand">{question.topic}</Badge>
              <Badge>{question.subtopic}</Badge>
            </div>
            <h1 className="mt-1 text-[21px] leading-snug font-normal tracking-[-0.015em] text-fg">
              <QuestionText text={question.prompt} />
            </h1>
            <div className="mt-2 grid gap-2.5">
              {question.options.map((option, optionIndex) => {
                const selected = chosen === optionIndex
                return (
                  <label
                    key={optionIndex}
                    className={cx(
                      'flex cursor-pointer items-start gap-3 rounded-[14px] px-4 py-3.5 ring-1 ring-inset transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-text',
                      selected ? 'bg-brand/8 ring-brand/50' : 'bg-surface-2 ring-line hover:bg-black/4 hover:ring-line-strong',
                    )}
                  >
                    <input type="radio" name={`question-${question.id}`} value={optionIndex} checked={selected} onChange={() => answerQuizQuestion(q.id, question.id, optionIndex)} className="sr-only" />
                    <span
                      aria-hidden
                      className={cx(
                        'round mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-medium ring-1 ring-inset transition-colors',
                        selected ? 'bg-brand text-on-brand ring-brand' : 'text-muted ring-line-strong',
                      )}
                    >
                      {selected ? <Check className="size-3.5" strokeWidth={3} /> : LETTERS[optionIndex]}
                    </span>
                    <span className="min-w-0 flex-1 text-[15px] leading-relaxed text-fg">
                      <QuestionText text={option} />
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t pt-5">
            <Button variant="ghost" icon={<ArrowLeft className="size-4" />} disabled={currentIndex === 0} onClick={() => setQuizCurrent(q.id, currentIndex - 1)}>
              Previous
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              {currentIndex < total - 1 ? (
                <>
                  <Button variant="secondary" icon={<Send className="size-4" />} onClick={() => setConfirm(true)}>
                    Submit
                  </Button>
                  <Button iconRight={<ArrowRight className="size-4" />} onClick={() => setQuizCurrent(q.id, currentIndex + 1)}>
                    Next question
                  </Button>
                </>
              ) : (
                <Button icon={<Send className="size-4" />} onClick={() => setConfirm(true)}>
                  Submit answers
                </Button>
              )}
            </div>
          </div>
        </Card>
      </Container>

      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Submit your answers?"
        description={unanswered > 0 ? `${plural(unanswered, 'question')} ${unanswered === 1 ? 'is' : 'are'} unanswered. You cannot change answers after you submit.` : 'You answered every question. You cannot change answers after you submit.'}
      >
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(false)}>
            Keep working
          </Button>
          <Button onClick={submit} icon={<Send className="size-4" />}>
            Submit answers
          </Button>
        </div>
      </Modal>
    </QuizFrame>
  )
}

function Result({ q, session }: { q: Questionnaire; session: QuizSession }) {
  const used = Math.max(0, Math.round(((session.submittedAt ?? Date.now()) - session.startedAt) / 1000))
  const total = q.questions.length
  const answered = q.questions.filter((x) => session.answers[x.id] !== undefined).length
  const unanswered = total - answered

  return (
    <Container className="py-6 sm:py-8">
      <Card className="p-6 sm:p-7">
        <p className="text-[13px] font-medium text-brand-text">Questionnaire submitted</p>
        <h1 className="mt-1 text-[28px] leading-tight font-normal tracking-[-0.025em] sm:text-[34px]">{q.title}</h1>
        <p className="mt-2 max-w-[640px] text-[15px] leading-relaxed text-muted">
          {session.candidateName}, you used {formatClock(used)} of {formatClock(q.minutes * 60)} and answered {answered} of {total} {total === 1 ? 'question' : 'questions'}.{unanswered > 0 ? ` ${plural(unanswered, 'question')} left unanswered.` : ''} Your answers are saved.
        </p>
      </Card>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4">
        <h2 className="text-[20px] font-medium">Your answers</h2>
        {q.questions.map((question, index) => {
          const chosen = session.answers[question.id]
          return (
            <Card as="article" key={question.id} className="p-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="grid size-7 place-items-center rounded-[9px] bg-black/6 text-[13px] font-medium text-muted tabular-nums">{index + 1}</span>
                <Badge tone={chosen === undefined ? 'amber' : 'brand'}>{chosen === undefined ? 'Not answered' : 'Answered'}</Badge>
                <Badge tone="brand">{question.topic}</Badge>
                <Badge>{question.subtopic}</Badge>
              </div>
              <h3 className="mt-3 text-[16.5px] leading-snug font-medium text-fg">
                <QuestionText text={question.prompt} />
              </h3>
              <p className="mt-2 rounded-[12px] bg-surface-2 px-3.5 py-3 text-[14.5px] leading-relaxed text-muted ring-1 ring-inset ring-line">
                {chosen === undefined ? 'No answer given.' : <QuestionText text={question.options[chosen] ?? ''} />}
              </p>
            </Card>
          )
        })}
      </div>
    </Container>
  )
}

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(id)
  }, [ms])
  return now
}
