import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, BrainCircuit, Check, CircleCheck, CircleX, RotateCcw, Sparkles, X } from 'lucide-react'

import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { Card, CardHeader } from '../components/Card'
import { Container } from '../components/Container'
import { Input } from '../components/Field'
import { QuestionText } from '../components/QuestionText'
import { useToast } from '../components/Toast'
import { cx } from '../lib/cx'
import { plural } from '../lib/format'
import { LETTERS, allBankQuestions, refreshDbQuestions, useAdminQuestions, useAdminTopics, useDbQuestions } from '../lib/questionnaires'
import { MGPT_LENGTH, MGPT_RANK_COUNT, answerMgpt, clearMgpt, mgptResult, startMgpt, useMgptSession } from '../lib/mgpt'
import type { MgptSession, MgptStep } from '../lib/mgpt'
import { publishMgptSession } from '../lib/mgptLive'

/** MGPT: Machine Graded Performance Test. It starts easy and gets harder after each right answer. The difficulty rank stays internal: the candidate never sees it. */
export function Mgpt() {
  const [topics] = useAdminTopics()
  const [customQuestions] = useAdminQuestions()
  const [dbQuestions] = useDbQuestions()
  const [session, setSession] = useMgptSession()
  useEffect(() => {
    void refreshDbQuestions()
  }, [])
  // Send the attempt to the server so the interviewer can watch it live in Admin. The candidate sees nothing.
  useEffect(() => {
    if (!session || !session.id) return
    void publishMgptSession(session)
    if (session.finishedAt) return
    const timer = window.setInterval(() => void publishMgptSession(session), 10000)
    return () => window.clearInterval(timer)
  }, [session])
  const bank = useMemo(() => allBankQuestions(customQuestions, dbQuestions), [customQuestions, dbQuestions])
  const active = session && !session.finishedAt && session.current

  const start = (name: string) => {
    const next = startMgpt(name, bank, topics)
    setSession(next)
  }

  return (
    <Container wide className="py-10">
      <p className="text-[13px] font-medium text-brand-text">MGPT</p>
      <h1 className="mt-1 text-[32px] leading-tight font-normal tracking-[-0.025em]">MGPT Machine Graded Performance Test</h1>
      <p className="mt-1 max-w-[760px] text-[15px] text-muted">
        An adaptive test over the whole question bank. It starts easy. A right answer makes the next question harder. A wrong answer makes the next question easier. The test ends after {MGPT_LENGTH} questions, or when you answer the hardest question right.
      </p>

      <div className="mt-8">
        {!session && <Intro onStart={start} />}
        {active && (
          <Active
            key={session.steps.length}
            session={session}
            onAnswer={(chosen) => setSession((s) => (s ? answerMgpt(s, bank, topics, chosen) : s))}
          />
        )}
        {session && session.finishedAt && (
          <Result
            session={session}
            onRestart={() => {
              clearMgpt()
            }}
          />
        )}
      </div>
    </Container>
  )
}

function Intro({ onStart }: { onStart: (name: string) => void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const clean = name.trim()
    if (clean.length < 2) return setError('Enter your name to start.')
    if (clean.length > 50) return setError('Keep your name under 50 characters.')
    setError('')
    onStart(clean)
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
      <Card className="p-6">
        <CardHeader title="How the test works" sub="The test adapts to your answers" />
        <ol className="mt-5 grid gap-3">
          {[
            'It starts with an easy question.',
            'Answer right and the next question is harder.',
            'Answer wrong and the next question is easier.',
            'A right answer to the hardest question ends the test.',
            `The test has up to ${MGPT_LENGTH} questions.`,
          ].map((rule, index) => (
            <li key={rule} className="flex items-start gap-3 text-[15px] leading-relaxed text-muted">
              <span aria-hidden className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-brand/12 text-[12.5px] font-semibold text-brand-text">
                {index + 1}
              </span>
              {rule}
            </li>
          ))}
        </ol>
      </Card>

      <Card className="p-6">
        <div className="flex items-center gap-2 text-[17px] font-medium">
          <BrainCircuit aria-hidden className="size-5 text-brand-text" />
          Start the test
        </div>
        <p className="mt-1 text-[14px] text-muted">Enter your name. The machine grades each answer as you go.</p>
        <form onSubmit={submit} noValidate className="mt-5 grid gap-4">
          <Input label="Your name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={error} maxLength={50} placeholder="e.g. Priya Sharma" />
          <Button type="submit" size="lg" icon={<Sparkles className="size-4" />}>
            Start MGPT
          </Button>
        </form>
      </Card>
    </div>
  )
}

function Active({ session, onAnswer }: { session: MgptSession; onAnswer: (chosen: number) => void }) {
  const current = session.current!
  const { question, topic, rank } = current
  const [chosen, setChosen] = useState<number | null>(null)
  const answered = chosen !== null
  const correct = chosen === question.answer
  const last = session.steps.length + 1 >= MGPT_LENGTH || (correct && rank === MGPT_RANK_COUNT)

  return (
    <div className="grid gap-5">
      <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-medium">{session.candidateName}</p>
          <p className="text-[13px] text-muted">
            Question {session.steps.length + 1} of up to {MGPT_LENGTH}
          </p>
        </div>
      </Card>

      <Card className="p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>{topic}</Badge>
          <Badge>{question.subtopic}</Badge>
        </div>
        <h2 className="mt-3 text-[19px] leading-snug font-medium text-fg sm:text-[21px]">
          <QuestionText text={question.prompt} />
        </h2>

        <div className="mt-5 grid gap-2.5" role="group" aria-label="Answer options">
          {question.options.map((option, index) => {
            const isRight = index === question.answer
            const isChosen = index === chosen
            return (
              <button
                key={index}
                type="button"
                disabled={answered}
                onClick={() => setChosen(index)}
                className={cx(
                  'flex w-full items-start gap-3 rounded-[14px] px-3.5 py-3 text-left text-[14.5px] leading-relaxed ring-1 ring-inset transition-colors',
                  !answered && 'bg-surface-2 text-fg ring-line hover:bg-brand/6 hover:ring-brand/40',
                  answered && isRight && 'bg-brand/10 text-fg ring-brand/50',
                  answered && isChosen && !isRight && 'bg-danger/8 text-fg ring-danger/40',
                  answered && !isChosen && !isRight && 'bg-surface-2 text-muted ring-line',
                )}
              >
                <span
                  aria-hidden
                  className={cx(
                    'mt-px grid size-6 shrink-0 place-items-center rounded-[7px] text-[12.5px] font-medium',
                    answered && isRight ? 'bg-brand text-on-brand' : answered && isChosen ? 'bg-danger text-white' : 'bg-black/6 text-muted',
                  )}
                >
                  {answered && isRight ? <Check className="size-3.5" strokeWidth={3} /> : answered && isChosen ? <X className="size-3.5" strokeWidth={3} /> : LETTERS[index]}
                </span>
                <span className="min-w-0 flex-1">
                  <QuestionText text={option} />
                </span>
              </button>
            )
          })}
        </div>

        {answered && (
          <div className="mt-5 grid gap-3">
            <div
              className={cx(
                'rounded-[12px] px-3.5 py-3 text-[14px] ring-1 ring-inset',
                correct ? 'bg-brand/8 ring-brand/35' : 'bg-danger/6 ring-danger/30',
              )}
            >
              <p className={cx('inline-flex items-center gap-1.5 font-medium', correct ? 'text-brand-text' : 'text-danger')}>
                {correct ? <CircleCheck aria-hidden className="size-4" /> : <CircleX aria-hidden className="size-4" />}
                {correct ? `Correct. ` : `Not correct. The right answer is ${LETTERS[question.answer]}. `}
                <span className="font-normal text-muted">
                  {correct && rank === MGPT_RANK_COUNT ? 'You reached the top level.' : correct ? 'Right answer.' : 'Keep going.'}
                </span>
              </p>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">
                <span className="font-medium text-fg">Why: </span>
                <QuestionText text={question.explanation} />
              </p>
            </div>
            <div className="flex justify-end">
              <Button icon={<ArrowRight className="size-4" />} onClick={() => onAnswer(chosen)}>
                {last ? 'See my result' : 'Next question'}
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}

function Result({ session, onRestart }: { session: MgptSession; onRestart: () => void }) {
  const toast = useToast()
  const result = mgptResult(session)

  return (
    <div className="grid gap-5">
      <Card className="p-6 sm:p-7">
        <p className="text-[13px] font-medium text-brand-text">MGPT result, graded by machine</p>
        <h2 className="mt-1 text-[26px] leading-tight font-normal tracking-[-0.025em] sm:text-[30px]">{session.candidateName}</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-[14px] bg-surface-2 p-4 ring-1 ring-inset ring-line">
            <p className="text-[13px] text-muted">Score</p>
            <p className="mt-1 text-[30px] leading-none font-semibold tracking-[-0.03em] text-fg">{result.percent}%</p>
            <p className="mt-1.5 text-[13px] text-muted">
              {result.correct} of {plural(result.total, 'answer')} correct
            </p>
          </div>
          <div className="rounded-[14px] bg-surface-2 p-4 ring-1 ring-inset ring-line">
            <p className="text-[13px] text-muted">Test status</p>
            <p className="mt-1 text-[22px] leading-tight font-semibold tracking-[-0.02em] text-fg">{result.mastered ? 'Top level reached' : 'Finished'}</p>
            <p className="mt-1.5 text-[13px] text-muted">{result.mastered ? 'Hardest question answered right' : `Stopped after ${plural(result.total, 'question')}`}</p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-2 border-t pt-5">
          <Button
            icon={<RotateCcw className="size-4" />}
            onClick={() => {
              onRestart()
              toast('Test cleared. You can start again.')
            }}
          >
            Take the test again
          </Button>
        </div>
      </Card>

      <div className="grid gap-4">
        <h2 className="text-[17px] font-medium">Your answers</h2>
        {session.steps.map((step, index) => (
          <ReviewCard key={step.question.id + index} step={step} index={index} />
        ))}
      </div>
    </div>
  )
}

function ReviewCard({ step, index }: { step: MgptStep; index: number }) {
  const { question, topic, chosen, correct } = step
  return (
    <Card as="article" className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid size-7 place-items-center rounded-[9px] bg-black/6 text-[13px] font-medium text-muted tabular-nums">{index + 1}</span>
        <Badge>{topic}</Badge>
        <Badge>{question.subtopic}</Badge>
        <Badge tone={correct ? 'brand' : 'danger'}>{correct ? 'Correct' : `Wrong, answer ${LETTERS[question.answer]}`}</Badge>
      </div>
      <h3 className="mt-3 text-[16.5px] leading-snug font-medium text-fg">
        <QuestionText text={question.prompt} />
      </h3>
      <ol className="mt-4 grid gap-2">
        {question.options.map((option, optionIndex) => {
          const isRight = optionIndex === question.answer
          const isChosen = optionIndex === chosen
          return (
            <li
              key={optionIndex}
              className={cx(
                'flex items-start gap-3 rounded-[12px] px-3.5 py-2.5 text-[14.5px] ring-1 ring-inset',
                isRight ? 'bg-brand/8 text-fg ring-brand/40' : isChosen ? 'bg-danger/6 text-fg ring-danger/30' : 'bg-surface-2 text-muted ring-line',
              )}
            >
              <span aria-hidden className={cx('mt-px grid size-6 shrink-0 place-items-center rounded-[7px] text-[12.5px] font-medium', isRight ? 'bg-brand text-on-brand' : isChosen ? 'bg-danger text-white' : 'bg-black/6 text-muted')}>
                {LETTERS[optionIndex]}
              </span>
              <span className="min-w-0 flex-1 leading-relaxed">
                <QuestionText text={option} />
              </span>
              {isChosen && (
                <span className={cx('inline-flex shrink-0 items-center gap-1 text-[12.5px] font-medium', isRight ? 'text-brand-text' : 'text-danger')}>
                  {isRight ? <CircleCheck aria-hidden className="size-4" /> : <CircleX aria-hidden className="size-4" />}
                  Your answer
                </span>
              )}
              {isRight && !isChosen && (
                <span className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-medium text-brand-text">
                  <CircleCheck aria-hidden className="size-4" /> Right answer
                </span>
              )}
            </li>
          )
        })}
      </ol>
      <div className="mt-4 rounded-[12px] bg-raised/70 px-3.5 py-3 text-[13.5px] leading-relaxed text-muted ring-1 ring-inset ring-line">
        <span className="font-medium text-brand-text">Why: </span>
        <QuestionText text={question.explanation} />
      </div>
    </Card>
  )
}
