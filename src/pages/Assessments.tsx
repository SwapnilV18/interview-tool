import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowDown, ArrowUp, ClipboardList, Clock, Copy, ExternalLink, Eye, Plus, Sparkles, Trash2, X } from 'lucide-react'

import { Badge, difficultyTone } from '../components/Badge'
import { Button, ButtonLink, IconButton } from '../components/Button'
import { Card, CardHeader } from '../components/Card'
import { Container } from '../components/Container'
import { Input, Select, Switch } from '../components/Field'
import { EmptyState } from '../components/Misc'
import { Modal } from '../components/Modal'
import { useToast } from '../components/Toast'
import { ROLES } from '../data'
import { assessmentQuestions, deleteAssessment, neededMinutes, publishAssessments, questionMinutes } from '../lib/assessments'
import { cx } from '../lib/cx'
import { formatDate, plural } from '../lib/format'
import { absoluteUrl } from '../lib/router'
import { EMPTY_DRAFT, questionById, useAssessments, useDraft } from '../lib/store'
import type { Assessment } from '../lib/store'
import type { Errors } from '../shared/validate'
import { getAnyProblem } from '../data'
import type { Problem } from '../data'

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']

/** The assessment builder (questions come from the library) and the saved assessments with share links. */
export function Assessments() {
  const [draft, setDraft] = useDraft()
  const [saved, setSaved] = useAssessments()
  const [errors, setErrors] = useState<Errors>({})
  const [remove, setRemove] = useState<Assessment | null>(null)
  const [answersFor, setAnswersFor] = useState<Assessment | null>(null)
  const toast = useToast()

  // Share saved assessments with the server so their candidate links open in any browser.
  // Also send them again when the tab regains focus, in case the server restarted.
  useEffect(() => {
    publishAssessments(saved)
    const onFocus = () => publishAssessments(saved)
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [saved])

  // Drop question ids that left the library (for example the old JavaScript coding questions).
  useEffect(() => {
    let changed = false
    const next = saved.map((a) => {
      const ids = a.questionIds.filter((qid) => !!questionById(qid))
      if (ids.length === a.questionIds.length) return a
      changed = true
      return { ...a, questionIds: ids }
    })
    if (changed) setSaved(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const questions = draft.questionIds.map(questionById).filter((q) => !!q)
  const total = questions.reduce((n, q) => n + questionMinutes(draft, q), 0)

  const move = (i: number, by: number) =>
    setDraft((d) => {
      const ids = [...d.questionIds]
      const [x] = ids.splice(i, 1)
      ids.splice(i + by, 0, x!)
      return { ...d, questionIds: ids }
    })

  const setQuestionMinutes = (id: string, raw: string) => {
    const n = raw === '' ? 1 : Math.max(1, Math.min(240, Math.round(Number(raw)) || 1))
    setDraft((d) => ({ ...d, minutesByQuestion: { ...d.minutesByQuestion, [id]: n } }))
  }

  const removeQuestion = (id: string) =>
    setDraft((d) => {
      const next = { ...d.minutesByQuestion }
      delete next[id]
      return { ...d, questionIds: d.questionIds.filter((x) => x !== id), minutesByQuestion: next }
    })

  const save = (e: FormEvent) => {
    e.preventDefault()
    const errs: Errors = {}
    if (draft.name.trim().length < 2) errs.name = 'Name the code test, for example “Backend screen”.'
    if (!questions.length) errs.questions = 'Add at least one question from the library.'
    if (!Number.isFinite(draft.minutes) || draft.minutes < 3 || draft.minutes > 240) errs.minutes = 'Set a time limit from 3 to 240 minutes.'
    else if (total > draft.minutes) errs.minutes = `The questions need ${total} minutes. Raise the limit or lower a question's minutes.`
    setErrors(errs)
    if (Object.keys(errs).length) return
    // Drop question ids that are no longer in the library (for example old JavaScript questions).
    const minutesByQuestion: Record<string, number> = {}
    for (const q of questions) {
      if (draft.minutesByQuestion?.[q.id] !== undefined) minutesByQuestion[q.id] = questionMinutes(draft, q)
    }
    const a: Assessment = {
      ...draft,
      name: draft.name.trim(),
      minutes: Math.round(draft.minutes),
      questionIds: questions.map((q) => q.id),
      minutesByQuestion,
      id: `as-${Date.now().toString(36)}`,
      invited: [],
      createdAt: new Date().toISOString(),
    }
    setSaved((s) => [a, ...s])
    setDraft({ ...EMPTY_DRAFT, questionIds: [], minutesByQuestion: {} })
    toast(`Saved ${a.name}. Copy the candidate link to share it.`)
  }

  const copyLink = async (a: Assessment) => {
    const link = absoluteUrl(`/assessment/${a.id}`)
    try {
      await navigator.clipboard.writeText(link)
      toast('Candidate link copied.')
    } catch {
      toast(`Copy is blocked here. Open the candidate link and copy it from the address bar: ${link}`)
    }
  }

  return (
    <Container wide className="py-10">
      <h1 className="text-[32px] leading-tight font-normal tracking-[-0.025em]">Code tests</h1>
      <p className="mt-1 text-[15px] text-muted">Build a code test from library questions, then share a link with the candidate.</p>

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Card className="p-6">
          <form onSubmit={save} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-5">
            <CardHeader title="New code test" sub="Your draft saves as you go" />
            <Input label="Name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Backend screen, autumn" error={errors.name} />
            <div className="grid gap-5 sm:grid-cols-2">
              <Select label="Role" value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value })}>
                {ROLES.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </Select>
              <Input
                label="Time limit (minutes)"
                type="number"
                min={3}
                max={240}
                value={draft.minutes === 0 ? '' : String(draft.minutes)}
                onChange={(e) => setDraft({ ...draft, minutes: e.target.value === '' ? 0 : Number(e.target.value) })}
                error={errors.minutes}
                hint="Any value from 3 to 240 minutes."
              />
            </div>
            <Switch label="Allow the pair assistant" checked={draft.aiAllowed} onChange={(v) => setDraft({ ...draft, aiAllowed: v })} />

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[14px] font-medium">Questions</h3>
                <span className="text-[13px] text-muted">
                  {plural(questions.length, 'question')}, {total} min of {draft.minutes || 0} min
                </span>
              </div>
              {questions.length === 0 ? (
                <div className="rounded-[14px] border border-dashed border-line-strong px-4 py-6 text-center text-[14px] text-muted">No questions yet.</div>
              ) : (
                <ol className="flex flex-col gap-2">
                  {questions.map((q, i) => (
                    <li key={q.id} className="flex items-center gap-3 rounded-[14px] bg-surface-2 py-2 pr-2 pl-4 ring-1 ring-inset ring-line">
                      <span className="w-4 text-[13px] text-faint tabular-nums">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14.5px]">{q.title}</p>
                        <p className="truncate text-[12.5px] text-muted">
                          {q.type}, {q.languages.join(', ')}
                        </p>
                      </div>
                      <Badge tone={difficultyTone[q.difficulty]} className="hidden sm:inline-flex">{q.difficulty}</Badge>
                      <label className="flex shrink-0 items-center gap-1 text-[12.5px] text-muted">
                        <input
                          type="number"
                          min={1}
                          max={240}
                          value={questionMinutes(draft, q)}
                          onChange={(e) => setQuestionMinutes(q.id, e.target.value)}
                          aria-label={`Minutes for ${q.title}`}
                          className="h-8 w-14 rounded-[8px] bg-white px-2 text-right text-[13px] text-fg ring-1 ring-inset ring-line-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/80"
                        />
                        min
                      </label>
                      <IconButton size="sm" label={`Move ${q.title} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                        <ArrowUp className="size-4" />
                      </IconButton>
                      <IconButton size="sm" label={`Move ${q.title} down`} disabled={i === questions.length - 1} onClick={() => move(i, 1)}>
                        <ArrowDown className="size-4" />
                      </IconButton>
                      <IconButton size="sm" label={`Remove ${q.title}`} onClick={() => removeQuestion(q.id)}>
                        <X className="size-4" />
                      </IconButton>
                    </li>
                  ))}
                </ol>
              )}
              {errors.questions && (
                <p role="alert" className="mt-2 text-[13px] text-danger">
                  {errors.questions}
                </p>
              )}
              <ButtonLink href="/library" variant="ghost" icon={<Plus className="size-4" />} className="mt-2 -ml-2">
                Add from library
              </ButtonLink>
            </div>
            <div className="flex justify-end gap-2 border-t pt-5">
              <Button variant="ghost" onClick={() => { setDraft({ ...EMPTY_DRAFT, questionIds: [], minutesByQuestion: {} }); setErrors({}) }}>
                Clear
              </Button>
              <Button type="submit">Save code test</Button>
            </div>
          </form>
        </Card>

        <div className="grid gap-4">
          <h2 className="text-[17px] font-medium">Saved</h2>
          {saved.length === 0 ? (
            <EmptyState icon={<ClipboardList className="size-5" />} title="No saved code tests" body="Save the draft on the left and it appears here, ready to share by link." />
          ) : (
            saved.map((a) => (
              <Card key={a.id} className="p-5">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-[16.5px] font-medium">{a.name}</h3>
                    <p className="text-[13.5px] text-muted">
                      {a.role}, created {formatDate(a.createdAt)}
                    </p>
                  </div>
                  <IconButton size="sm" label={`Delete ${a.name}`} onClick={() => setRemove(a)}>
                    <Trash2 className="size-4" />
                  </IconButton>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Badge>{plural(assessmentQuestions(a).length, 'question')}</Badge>
                  <Badge>
                    <Clock aria-hidden className="size-3" /> {a.minutes} min
                  </Badge>
                  {a.aiAllowed && (
                    <Badge tone="brand">
                      <Sparkles aria-hidden className="size-3" /> Assistant on
                    </Badge>
                  )}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button size="sm" icon={<Copy className="size-3.5" />} onClick={() => void copyLink(a)}>
                    Copy candidate link
                  </Button>
                  <ButtonLink href={`/assessment/${a.id}`} target="_blank" rel="noreferrer" variant="secondary" size="sm" icon={<ExternalLink className="size-3.5" />}>
                    Open candidate view
                  </ButtonLink>
                  <Button variant="ghost" size="sm" icon={<Eye className="size-3.5" />} onClick={() => setAnswersFor(a)}>
                    Questions &amp; answers
                  </Button>
                </div>
              </Card>
            ))
          )}
        </div>
      </div>

      {answersFor && <AnswersModal a={answersFor} onClose={() => setAnswersFor(null)} />}

      <Modal open={!!remove} onClose={() => setRemove(null)} title={`Delete ${remove?.name ?? ''}?`} description="The candidate link stops working. This cannot be undone.">
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRemove(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              setSaved((s) => s.filter((x) => x.id !== remove!.id))
              deleteAssessment(remove!.id)
              toast(`Deleted ${remove!.name}.`)
              setRemove(null)
            }}
          >
            Delete
          </Button>
        </div>
      </Modal>
    </Container>
  )
}

const javaLabel = (p: Problem) => (p.lang === 'java' ? (p.javaVersion ?? 'Java') : 'JavaScript')

/** Admin-only view of a saved code test: each question, the right answer and the model solution. */
function AnswersModal({ a, onClose }: { a: Assessment; onClose: () => void }) {
  const questions = assessmentQuestions(a)
  return (
    <Modal
      open
      onClose={onClose}
      title={`${a.name}: questions and answers`}
      description={`${plural(questions.length, 'question')}, ${neededMinutes(a)} min of questions in a ${a.minutes} min test. Only you see this; the candidate sees the same questions without the answers.`}
      className="max-h-[90vh] max-w-3xl overflow-y-auto"
    >
      <ol className="grid gap-4">
        {questions.map((q, index) => {
          const p = q.problemId ? getAnyProblem(q.problemId) : null
          return (
            <li key={q.id} className="rounded-[14px] bg-surface-2 p-4 ring-1 ring-inset ring-line">
              <div className="flex flex-wrap items-center gap-2">
                <span className="grid size-7 place-items-center rounded-[9px] bg-black/6 text-[13px] font-medium text-muted tabular-nums">{index + 1}</span>
                <Badge tone={difficultyTone[q.difficulty]}>{q.difficulty}</Badge>
                <Badge>{q.type}</Badge>
                <Badge>{q.skill}</Badge>
                <Badge>{questionMinutes(a, q)} min</Badge>
                {q.languages.length > 0 && <Badge tone="info">{q.languages.join(', ')}</Badge>}
              </div>
              <h3 className="mt-3 text-[16.5px] leading-snug font-medium text-fg">{q.title}</h3>
              <p className="mt-1 text-[14px] leading-relaxed text-muted">{p ? p.statement.join(' ') : q.summary}</p>
              {q.code && (
                <pre className="scrollbar-thin mt-3 max-h-[320px] overflow-auto rounded-[12px] bg-white p-3 font-mono text-[12px] leading-5 text-fg ring-1 ring-inset ring-line">{q.code}</pre>
              )}
              {q.choices ? (
                <div className="mt-3 grid gap-1.5">
                  <p className="text-[13px] font-medium text-brand-text">Answer key</p>
                  <ol className="grid gap-1.5">
                    {q.choices.map((choice, i) => (
                      <li
                        key={i}
                        className={cx(
                          'rounded-[10px] px-3 py-2 font-mono text-[12.5px] leading-5 ring-1 ring-inset',
                          i === q.answer ? 'bg-brand/8 text-fg ring-brand/40' : 'bg-white text-muted ring-line',
                        )}
                      >
                        <span className="mr-2 font-sans font-medium">{LETTERS[i]}</span>
                        {choice}
                        {i === q.answer && <span className="ml-2 font-sans text-[12px] font-medium text-brand-text">Right answer</span>}
                      </li>
                    ))}
                  </ol>
                  {q.explanation && <p className="mt-1 text-[13.5px] leading-relaxed text-muted">{q.explanation}</p>}
                </div>
              ) : p ? (
                <div className="mt-3 grid gap-2">
                  <p className="text-[13px] font-medium text-brand-text">Answer key: model solution ({javaLabel(p)})</p>
                  <pre className="scrollbar-thin max-h-[360px] overflow-auto rounded-[12px] bg-white p-3 font-mono text-[12px] leading-5 text-fg ring-1 ring-inset ring-line">{p.solution}</pre>
                  <p className="text-[13px] text-muted">
                    {plural(p.tests.length, 'test')} in the harness.{' '}
                    {p.lang === 'java' ? 'The candidate sees every test.' : `The candidate sees ${p.tests.filter((t) => !t.hidden).length} of them; the hidden tests stay in the browser.`}
                  </p>
                </div>
              ) : q.answerText ? (
                <div className="mt-3 grid gap-2">
                  <p className="text-[13px] font-medium text-brand-text">Answer key</p>
                  <p className="rounded-[12px] bg-white px-3.5 py-3 text-[14px] leading-relaxed whitespace-pre-wrap text-muted ring-1 ring-inset ring-line">{q.answerText}</p>
                </div>
              ) : (
                <p className="mt-3 text-[13.5px] text-muted">Open answer. There is no single answer key for this question.</p>
              )}
            </li>
          )
        })}
      </ol>
    </Modal>
  )
}
