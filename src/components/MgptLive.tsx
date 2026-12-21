import { useEffect, useMemo, useState } from 'react'
import { Activity, Check } from 'lucide-react'

import { Badge } from './Badge'
import { Card, CardHeader } from './Card'
import { QuestionText } from './QuestionText'
import { cx } from '../lib/cx'
import { LETTERS } from '../lib/questionnaires'
import { MGPT_RANK_COUNT, rankLabel } from '../lib/mgpt'
import type { MgptCurrent } from '../lib/mgpt'
import { fetchLiveMgptSessions } from '../lib/mgptLive'
import type { LiveMgptSession } from '../lib/mgptLive'

const RANKS = Array.from({ length: MGPT_RANK_COUNT }, (_, i) => i + 1)
/** The candidate page sends a heartbeat every 10 seconds, so a session with no update for 60 seconds is away. */
const ACTIVE_MS = 60_000
/** The live view lists attempts from the last 7 days: candidates no longer see their own result. */
const RECENT_MS = 7 * 24 * 3_600_000

function statusOf(s: LiveMgptSession, now: number) {
  if (s.finishedAt) return { live: false, label: 'Finished' }
  return now - s.updatedAt < ACTIVE_MS ? { live: true, label: 'In progress' } : { live: false, label: 'Away' }
}

function ago(ms: number, now: number) {
  const s = Math.max(0, Math.round((now - ms) / 1000))
  if (s < 5) return 'just now'
  if (s < 60) return `${s} sec ago`
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  return `${Math.round(m / 60)} h ago`
}

/** Admin live view: watch candidates take the MGPT test. The rank is visible here only. */
export function MgptLive() {
  const [sessions, setSessions] = useState<LiveMgptSession[]>([])
  const [offline, setOffline] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [selectedId, setSelectedId] = useState('')
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let stopped = false
    const tick = async () => {
      const list = await fetchLiveMgptSessions()
      if (stopped) return
      setLoaded(true)
      setNow(Date.now())
      if (list === null) {
        setOffline(true)
        return
      }
      setOffline(false)
      setSessions(list)
    }
    void tick()
    const timer = window.setInterval(tick, 2000)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [])

  const list = useMemo(
    () =>
      [...sessions]
        .filter((s) => now - s.updatedAt < RECENT_MS)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 12),
    [sessions, now],
  )
  const selected = list.find((s) => s.id === selectedId) ?? list[0] ?? null
  const liveCount = list.filter((s) => statusOf(s, now).live).length

  return (
    <Card className="mt-8 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Activity aria-hidden className="size-4 text-brand-text" /> MGPT live view
            </span>
          }
          sub="Watch a candidate take the MGPT test. The page updates every 2 seconds. The difficulty rank shows here only."
        />
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={liveCount > 0 ? 'brand' : 'neutral'} dot>
            {liveCount} {liveCount === 1 ? 'candidate' : 'candidates'} in progress
          </Badge>
        </div>
      </div>

      {offline ? (
        <p className="mt-5 rounded-[12px] bg-surface-2 px-3.5 py-3 text-[14px] text-muted ring-1 ring-inset ring-line">
          The live view needs the API server. Start the server, then reload this page.
        </p>
      ) : !loaded ? (
        <p className="mt-5 text-[14px] text-muted">Loading live sessions…</p>
      ) : list.length === 0 ? (
        <p className="mt-5 rounded-[12px] bg-surface-2 px-3.5 py-3 text-[14px] text-muted ring-1 ring-inset ring-line">
          No candidate has started the MGPT test yet. When someone starts it, they appear here.
        </p>
      ) : (
        <div className="mt-5 grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <ol className="grid gap-2">
            {list.map((s) => {
              const answered = s.steps.filter((x) => !x.skipped).length
              const correct = s.steps.filter((x) => x.correct && !x.skipped).length
              const { live, label } = statusOf(s, now)
              const on = selected?.id === s.id
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(s.id)}
                    aria-pressed={on}
                    className={cx(
                      'w-full rounded-[14px] px-3.5 py-3 text-left ring-1 ring-inset transition-colors',
                      on ? 'bg-brand/6 ring-brand/40' : 'bg-surface-2 ring-line hover:ring-line-strong',
                    )}
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium">{s.candidateName}</span>
                      <Badge tone={live ? 'brand' : 'neutral'} dot>
                        {label}
                      </Badge>
                    </span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
                      <span>
                        Question {Math.min(answered + (live && s.current ? 1 : 0), s.targetLength)} of {s.targetLength}
                      </span>
                      <span>
                        Rank {live && s.current ? s.current.rank : Math.max(1, s.highest)} of {MGPT_RANK_COUNT}
                      </span>
                      <span>
                        {correct} right of {answered} answered
                      </span>
                      <span className="ml-auto text-faint">{ago(s.updatedAt, now)}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>

          {selected && <Detail s={selected} live={statusOf(selected, now).live} />}
        </div>
      )}
    </Card>
  )
}

function Ladder({ current, highest }: { current: number; highest: number }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label={`Rank ${current} of ${MGPT_RANK_COUNT}`}>
      {RANKS.map((r) => {
        const reached = r <= highest
        const now = r === current
        return (
          <span
            key={r}
            className={cx(
              'inline-flex h-7 min-w-8 items-center justify-center gap-1 rounded-full px-2.5 text-[12.5px] font-medium ring-1 ring-inset',
              now
                ? 'bg-brand text-on-brand ring-brand shadow-cta'
                : reached
                  ? 'bg-brand/12 text-brand-text ring-brand/35'
                  : 'bg-surface-2 text-muted ring-line',
            )}
          >
            {reached && !now && <Check aria-hidden className="size-3" strokeWidth={3} />}R{r}
          </span>
        )
      })}
    </div>
  )
}

function Detail({ s, live }: { s: LiveMgptSession; live: boolean }) {
  const answered = s.steps.filter((x) => !x.skipped).length
  const correct = s.steps.filter((x) => x.correct && !x.skipped).length
  const current = live ? s.current : null
  const currentRank = current ? current.rank : Math.max(1, s.highest)
  const percent = answered > 0 ? Math.round((correct / answered) * 100) : 0

  return (
    <div className="grid content-start gap-4">
      <div className="rounded-[14px] bg-surface-2 p-4 ring-1 ring-inset ring-line">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-[17px] font-medium">{s.candidateName}</h3>
          <Badge tone={live ? 'brand' : 'neutral'} dot>
            {live ? 'In progress' : s.finishedAt ? 'Finished' : 'Away'}
          </Badge>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
          <span>
            Answered {answered} of {s.targetLength}
          </span>
          <span>
            {correct} right ({percent}%)
          </span>
          <span>
            Rank {currentRank} of {MGPT_RANK_COUNT}: {rankLabel(currentRank)}
          </span>
        </div>
        <div className="mt-3">
          <Ladder current={current ? current.rank : 0} highest={Math.max(s.highest, current ? current.rank - 1 : 0)} />
        </div>
      </div>

      {current && <CurrentQuestion current={current} />}

      {s.steps.length > 0 && (
        <div className="grid gap-2">
          <p className="text-[13px] font-medium text-muted">Answers so far</p>
          <ol className="grid gap-2">
            {s.steps.map((step, index) => {
              const chosenText = step.question.options[step.chosen] ?? ''
              const rightText = step.question.options[step.question.answer] ?? ''
              return (
                <li key={step.question.id + index} className="rounded-[12px] bg-surface-2 px-3.5 py-3 ring-1 ring-inset ring-line">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="grid size-6 place-items-center rounded-[7px] bg-black/6 text-[12px] font-medium text-muted tabular-nums">{index + 1}</span>
                    <Badge tone="brand">Rank {step.rank}</Badge>
                    <Badge>{step.topic}</Badge>
                    <Badge>{step.question.subtopic}</Badge>
                    <Badge tone={step.skipped ? 'neutral' : step.correct ? 'brand' : 'danger'}>{step.skipped ? 'Skipped' : step.correct ? 'Correct' : 'Wrong'}</Badge>
                  </div>
                  <p className="mt-2 text-[14px] leading-snug font-medium text-fg">
                    <QuestionText text={step.question.prompt} />
                  </p>
                  {!step.skipped && <p className="mt-1.5 text-[13px] text-muted">
                    Answer: {LETTERS[step.chosen] ?? '?'}. <QuestionText text={chosenText} />
                  </p>}
                  {!step.correct && (
                    <p className="text-[13px] text-muted">
                      Right answer: {LETTERS[step.question.answer] ?? '?'}. <QuestionText text={rightText} />
                    </p>
                  )}
                </li>
              )
            })}
          </ol>
        </div>
      )}

      {!current && s.steps.length > 0 && (
        <p className="rounded-[12px] bg-surface-2 px-3.5 py-3 text-[13.5px] text-muted ring-1 ring-inset ring-line">
          {s.finishedAt ? 'The test is finished.' : 'No update from this candidate in the last minute.'} Highest rank reached: {Math.max(1, s.highest)} of {MGPT_RANK_COUNT} ({rankLabel(Math.max(1, s.highest))}).
        </p>
      )}
    </div>
  )
}

function CurrentQuestion({ current }: { current: MgptCurrent }) {
  const { question, topic, rank } = current
  return (
    <div className="rounded-[14px] bg-surface-2 p-4 ring-1 ring-inset ring-line">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="brand">Question now: rank {rank} of {MGPT_RANK_COUNT}</Badge>
        <Badge>{rankLabel(rank)}</Badge>
        <Badge>{topic}</Badge>
        <Badge>{question.subtopic}</Badge>
      </div>
      <p className="mt-2 text-[15px] leading-snug font-medium text-fg">
        <QuestionText text={question.prompt} />
      </p>
      <ol className="mt-3 grid gap-1.5">
        {question.options.map((option, index) => {
          const right = index === question.answer
          return (
            <li
              key={index}
              className={cx(
                'flex items-start gap-2.5 rounded-[10px] px-3 py-2 text-[13.5px] ring-1 ring-inset',
                right ? 'bg-brand/8 text-fg ring-brand/40' : 'bg-white/60 text-muted ring-line',
              )}
            >
              <span aria-hidden className={cx('mt-px grid size-5 shrink-0 place-items-center rounded-[6px] text-[11.5px] font-medium', right ? 'bg-brand text-on-brand' : 'bg-black/6 text-muted')}>
                {LETTERS[index]}
              </span>
              <span className="min-w-0 flex-1 leading-relaxed">
                <QuestionText text={option} />
              </span>
              {right && <span className="shrink-0 text-[12px] font-medium text-brand-text">Right answer</span>}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
