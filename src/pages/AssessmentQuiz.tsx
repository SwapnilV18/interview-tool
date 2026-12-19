import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowLeft, Check, CircleAlert, Clock, ListChecks, Play, Send, Timer } from 'lucide-react'

import { Badge, difficultyTone } from '../components/Badge'
import { Button, ButtonLink } from '../components/Button'
import { Card } from '../components/Card'
import { CodeEditor } from '../components/CodeEditor'
import { Container } from '../components/Container'
import { Input, Textarea } from '../components/Field'
import { LogoMark } from '../components/Logo'
import { Modal } from '../components/Modal'
import { DiffView } from '../components/DiffView'
import { TestResults } from '../components/TestResults'
import { useToast } from '../components/Toast'
import { cx } from '../lib/cx'
import { formatClock, plural } from '../lib/format'
import {
  answerAssessmentQuestion,
  assessmentQuestions,
  questionMinutes,
  startAssessmentSession,
  submitAssessmentSession,
  useAssessmentSessions,
  useAssessmentSync,
} from '../lib/assessments'
import { runJavaQuestion } from '../lib/javaRun'
import type { AssessmentSession } from '../lib/assessments'
import { Link } from '../lib/router'
import { runTests } from '../lib/runner'
import type { RunResult } from '../lib/runner'
import { useAssessments } from '../lib/store'
import type { Assessment } from '../lib/store'
import { getAnyProblem } from '../data'
import type { Problem, Question } from '../data'

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']

/** Candidate assessment: enter a name, answer each question in a text box before time runs out, then submit. */
export function AssessmentQuiz({ id }: { id: string }) {
  const [saved] = useAssessments()
  const [sessions] = useAssessmentSessions()
  const now = useNow()
  const synced = useAssessmentSync(id)
  const a = saved.find((x) => x.id === id)
  const session = sessions[id]
  const questions = a ? assessmentQuestions(a) : []

  // The assessment submits automatically when the time runs out.
  useEffect(() => {
    if (!a || !session || session.submittedAt) return
    if (now - session.startedAt >= a.minutes * 60 * 1000) submitAssessmentSession(id)
  }, [now, a, session, id])

  if (!a && !synced) {
    return (
      <Frame
        right={
          <ButtonLink href="/" variant="ghost" size="sm" className="ml-auto" icon={<ArrowLeft className="size-4" />}>
            Back to home
          </ButtonLink>
        }
      >
        <div className="flex flex-1 items-center justify-center px-4 py-20" role="status" aria-live="polite">
          <p className="text-[15px] text-muted">Loading code test…</p>
        </div>
      </Frame>
    )
  }

  if (!a) {
    return (
      <Frame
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
            <h1 className="mt-4 text-[28px] leading-tight font-normal tracking-[-0.02em]">Code test not found</h1>
            <p className="mt-2 text-[15px] leading-relaxed text-muted">This link is invalid, or the code test was deleted, or the server was restarted after it was made. Ask the interviewer for a new link, or reload the page while the Code tests page is open.</p>
            <ButtonLink href="/" variant="secondary" className="mt-6" icon={<ArrowLeft className="size-4" />}>
              Back to home
            </ButtonLink>
          </div>
        </div>
      </Frame>
    )
  }

  if (!session) return <Intro a={a} count={questions.length} onStart={(name) => startAssessmentSession(id, name)} />

  if (session.submittedAt) {
    return (
      <Frame
        right={
          <>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-medium">{a.name}</p>
              <p className="truncate text-[12.5px] text-muted">{session.candidateName}</p>
            </div>
            <Badge tone="brand" dot>
              Submitted
            </Badge>
          </>
        }
      >
        <Result a={a} questions={questions} session={session} />
      </Frame>
    )
  }

  const left = a.minutes * 60 - (now - session.startedAt) / 1000
  return <Active a={a} questions={questions} session={session} left={left} />
}

function Frame({ children, right }: { children: ReactNode; right?: ReactNode }) {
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

function Intro({ a, count, onStart }: { a: Assessment; count: number; onStart: (name: string) => void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const rules = [
    'The timer starts when you begin.',
    'For coding questions, write code in the editor and run the tests.',
    'For other questions, type your answer in the box.',
    'Your answers save in this browser, so a reload is safe.',
    'The code test submits automatically when the time runs out.',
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
    <Frame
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
            <p className="text-[14px] font-medium text-brand-text">Code test</p>
            <h1 className="mt-3 text-balance text-[36px] leading-[1.06] font-normal tracking-[-0.03em] text-stage sm:text-[50px]">{a.name}</h1>
            <p className="mt-4 max-w-[560px] text-[17px] leading-relaxed text-muted">
              {a.role}. Answer {plural(count, 'question')} in {a.minutes} minutes.
            </p>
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
                  <p className="mt-0.5 text-[15px] font-medium text-fg">{a.minutes} minutes</p>
                </div>
                <div className="rounded-[12px] bg-surface-2 p-3.5 ring-1 ring-inset ring-line">
                  <ListChecks aria-hidden className="size-4 text-brand-text" />
                  <p className="mt-2 text-muted">Questions</p>
                  <p className="mt-0.5 text-[15px] font-medium text-fg">{plural(count, 'question')}</p>
                </div>
              </div>
              <Button type="submit" size="lg" className="w-full" icon={<Play className="size-4" />}>
                Start code test
              </Button>
            </form>
          </Card>
        </div>
      </div>
    </Frame>
  )
}

function Active({ a, questions, session, left }: { a: Assessment; questions: Question[]; session: AssessmentSession; left: number }) {
  const toast = useToast()
  const [confirm, setConfirm] = useState(false)
  const total = questions.length
  const answered = questions.filter((q) => (session.answers[q.id] ?? '').trim() !== '').length
  const unanswered = total - answered

  const submit = () => {
    submitAssessmentSession(a.id)
    setConfirm(false)
    toast('Submitted. Your answers are saved.')
  }

  const header = (
    <>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium">{a.name}</p>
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
    <Frame right={header}>
      <Container className="py-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-[22px] leading-tight font-normal tracking-[-0.02em]">{a.name}</h1>
          <p className="text-[13px] text-muted">
            {answered} of {total} answered
          </p>
        </div>
        <div className="round mt-3 h-1.5 overflow-hidden rounded-full bg-black/7" role="progressbar" aria-label="Questions answered" aria-valuemin={0} aria-valuemax={total} aria-valuenow={answered}>
          <div className="round h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${total ? (answered / total) * 100 : 0}%` }} />
        </div>

        <ol className="mt-6 grid gap-4">
          {questions.map((q, index) => (
            <QuestionCard key={q.id} a={a} q={q} index={index} session={session} />
          ))}
        </ol>

        <div className="mt-6 flex justify-end">
          <Button icon={<Send className="size-4" />} onClick={() => setConfirm(true)}>
            Submit answers
          </Button>
        </div>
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
    </Frame>
  )
}

function QuestionCard({ a, q, index, session }: { a: Assessment; q: Question; index: number; session: AssessmentSession }) {
  const problem = q.problemId ? getAnyProblem(q.problemId) : null
  const answer = session.answers[q.id] ?? ''
  const minutes = questionMinutes(a, q)
  return (
    <Card as="li" className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid size-7 place-items-center rounded-[9px] bg-black/6 text-[13px] font-medium text-muted tabular-nums">{index + 1}</span>
        <Badge tone={difficultyTone[q.difficulty]}>{q.difficulty}</Badge>
        <Badge>{q.type}</Badge>
        <Badge>{q.skill}</Badge>
        <Badge>{minutes} min</Badge>
        {q.languages.length > 0 && <Badge tone="info">{q.languages.join(', ')}</Badge>}
      </div>
      <h2 className="mt-3 text-[18px] leading-snug font-medium text-fg">{q.title}</h2>
      <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{q.summary}</p>
      {q.choices ? (
        <ChoiceTask a={a} q={q} index={index} session={session} />
      ) : problem ? (
        <ProblemTask a={a} q={q} index={index} problem={problem} session={session} />
      ) : (
        <>
          {q.code && <DiffView code={q.code} title={`Question ${index + 1}: ${q.title}`} requirements={q.requirements} className="mt-4" />}
          <Textarea
            label={`Your answer for question ${index + 1}`}
            value={answer}
            onChange={(e) => answerAssessmentQuestion(a.id, q.id, e.target.value)}
            placeholder={q.code ? 'Write your review comments here.' : 'Write your answer here.'}
            maxLength={5000}
            className="mt-4"
          />
        </>
      )}
    </Card>
  )
}

/** A multiple choice question: one of A-D. */
function ChoiceTask({ a, q, index, session }: { a: Assessment; q: Question; index: number; session: AssessmentSession }) {
  const given = session.answers[q.id] ?? ''
  return (
    <fieldset className="mt-4 grid gap-2">
      <legend className="mb-1 text-[14px] font-medium text-fg">Choose one answer for question {index + 1}</legend>
      {q.choices!.map((choice, i) => {
        const on = given === String(i)
        return (
          <label
            key={i}
            className={cx(
              'flex cursor-pointer items-start gap-3 rounded-[12px] px-3.5 py-3 text-[14.5px] ring-1 ring-inset transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-text',
              on ? 'bg-brand/8 ring-brand/50' : 'bg-surface-2 ring-line hover:bg-black/4',
            )}
          >
            <input type="radio" name={`q-${q.id}`} value={String(i)} checked={on} onChange={() => answerAssessmentQuestion(a.id, q.id, String(i))} className="sr-only" />
            <span aria-hidden className={cx('mt-0.5 grid size-4.5 shrink-0 place-items-center rounded-full ring-1 ring-inset', on ? 'ring-brand' : 'ring-black/30')}>
              {on && <span className="size-2.5 rounded-full bg-brand" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="mr-2 font-medium text-muted">{LETTERS[i]}</span>
              <span className="font-mono text-[13.5px] leading-relaxed break-words text-fg">{choice}</span>
            </span>
          </label>
        )
      })}
    </fieldset>
  )
}

/** A coding question: statement, examples, constraints, a code editor and the tests. Java runs on the home server. */
function ProblemTask({ a, q, index, problem, session }: { a: Assessment; q: Question; index: number; problem: Problem; session: AssessmentSession }) {
  const [run, setRun] = useState<RunResult | null>(null)
  const [running, setRunning] = useState(false)
  const code = session.answers[q.id] ?? problem.starter
  const isJava = problem.lang === 'java'
  const visibleTests = problem.tests.filter((t) => !t.hidden)

  const runCode = async () => {
    if (running) return
    setRunning(true)
    const result = isJava ? await runJavaQuestion(problem.id, code) : await runTests(code, problem.fn, visibleTests)
    setRun(result)
    setRunning(false)
  }

  return (
    <>
      <div className="mt-4 grid gap-3 text-[14.5px] leading-relaxed text-muted">
        {problem.statement.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>
      <h3 className="mt-5 text-[14px] font-medium text-fg">Examples</h3>
      <div className="mt-2 grid gap-2">
        {problem.examples.map((ex) => (
          <div key={ex.input} className="rounded-[12px] bg-surface-2 p-3 font-mono text-[12.5px] leading-5 ring-1 ring-inset ring-line">
            <div><span className="text-faint">Input </span><span className="text-fg">{ex.input}</span></div>
            <div><span className="text-faint">Output </span><span className="text-brand-text">{ex.output}</span></div>
            {ex.note && <div className="mt-1 font-sans text-[13px] text-muted">{ex.note}</div>}
          </div>
        ))}
      </div>
      <h3 className="mt-5 text-[14px] font-medium text-fg">Constraints</h3>
      <ul className="mt-2 grid list-disc gap-1 pl-5 text-[14px] text-muted marker:text-faint">
        {problem.constraints.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[14px] font-medium text-fg">Your code for question {index + 1}</p>
          <Badge tone="info">{isJava ? (problem.javaVersion ?? 'Java') : 'JavaScript'}</Badge>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void runCode()} loading={running} icon={<Play className="size-3.5" />}>
          Run tests
        </Button>
      </div>
      <CodeEditor
        label={`Code editor for question ${index + 1}: ${q.title}`}
        value={code}
        onChange={(v) => answerAssessmentQuestion(a.id, q.id, v)}
        className="mt-2 h-[360px] rounded-[12px]"
      />
      <p className="mt-2 text-[12.5px] text-muted">
        {isJava
          ? `Runs in ${problem.javaVersion ?? 'Java'} on the home server. Keep the class name Solution and the method ${problem.fn}.`
          : 'Runs in this browser.'}
      </p>
      {(run || running) && (
        <div className="mt-3">
          <TestResults run={run} running={running} />
        </div>
      )}
    </>
  )
}

function Result({ a, questions, session }: { a: Assessment; questions: Question[]; session: AssessmentSession }) {
  const used = Math.min(a.minutes * 60, Math.max(0, Math.round(((session.submittedAt ?? Date.now()) - session.startedAt) / 1000)))
  const answered = questions.filter((q) => (session.answers[q.id] ?? '').trim() !== '').length
  const unanswered = questions.length - answered

  return (
    <Container className="py-6 sm:py-8">
      <Card className="p-6 sm:p-7">
        <p className="text-[13px] font-medium text-brand-text">Code test submitted</p>
        <h1 className="mt-1 text-[28px] leading-tight font-normal tracking-[-0.025em] sm:text-[34px]">{a.name}</h1>
        <p className="mt-2 max-w-[640px] text-[15px] leading-relaxed text-muted">
          {session.candidateName}, you used {formatClock(used)} of {formatClock(a.minutes * 60)} and answered {answered} of {questions.length} {questions.length === 1 ? 'question' : 'questions'}.{unanswered > 0 ? ` ${plural(unanswered, 'question')} left unanswered.` : ''} Your answers are saved.
        </p>
      </Card>

      <div className="mt-6 grid gap-4">
        <h2 className="text-[20px] font-medium">Your answers</h2>
        {questions.map((q, index) => {
          const raw = (session.answers[q.id] ?? '').trim()
          const chosen = q.choices && raw !== '' ? Number(raw) : -1
          const given = q.choices ? (chosen >= 0 && q.choices[chosen] ? `${LETTERS[chosen]}. ${q.choices[chosen]}` : '') : raw
          const problem = q.problemId ? getAnyProblem(q.problemId) : null
          return (
            <Card as="article" key={q.id} className="p-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="grid size-7 place-items-center rounded-[9px] bg-black/6 text-[13px] font-medium text-muted tabular-nums">{index + 1}</span>
                <Badge tone={given ? 'brand' : 'amber'}>{given ? 'Answered' : 'Not answered'}</Badge>
                <Badge>{q.type}</Badge>
                <Badge>{q.skill}</Badge>
                <Badge>{questionMinutes(a, q)} min</Badge>
              </div>
              <h3 className="mt-3 text-[16.5px] leading-snug font-medium text-fg">{q.title}</h3>
              {q.summary && <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{q.summary}</p>}
              {problem ? (
                <div className="mt-4 grid gap-3 text-[14.5px] leading-relaxed text-muted">
                  {problem.statement.map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                </div>
              ) : (
                q.code && <DiffView code={q.code} title={`Question ${index + 1}: ${q.title}`} requirements={q.requirements} className="mt-4" />
              )}
              {problem && raw !== '' && (
                <>
                  <p className="mt-4 text-[13.5px] font-medium text-fg">Your code</p>
                  <pre className="scrollbar-thin mt-1.5 max-h-[420px] overflow-auto rounded-[12px] bg-surface-2 p-3.5 font-mono text-[12.5px] leading-5 whitespace-pre ring-1 ring-inset ring-line"><code>{raw}</code></pre>
                </>
              )}
              <p className="mt-4 text-[13.5px] font-medium text-fg">Your answer</p>
              <p className="mt-1.5 rounded-[12px] bg-surface-2 px-3.5 py-3 text-[14.5px] leading-relaxed whitespace-pre-wrap text-muted ring-1 ring-inset ring-line">{given || 'No answer given.'}</p>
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
