import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Check,
  CircleCheck,
  CircleX,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  ListChecks,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react'

import { Badge } from '../components/Badge'
import { Button, ButtonLink, IconButton } from '../components/Button'
import { Card, CardHeader } from '../components/Card'
import { Container } from '../components/Container'
import { Input, Select, Textarea } from '../components/Field'
import { EmptyState } from '../components/Misc'
import { MgptLive } from '../components/MgptLive'
import { Modal } from '../components/Modal'
import { QuestionText } from '../components/QuestionText'
import { useToast } from '../components/Toast'
import { cx } from '../lib/cx'
import { formatDate, plural } from '../lib/format'
import {
  LETTERS,
  allBankQuestions,
  autoTitle,
  countAvailable,
  deleteQuestionnaire,
  generateQuestions,
  publishQuestionnaires,
  refreshDbQuestions,
  selectedTopicIds,
  slugify,
  useAdminDraft,
  useAdminQuestions,
  useAdminTopics,
  useDbQuestions,
  useQuestionnaires,
  validateBuilder,
} from '../lib/questionnaires'
import type { BuilderDraft, Questionnaire } from '../lib/questionnaires'
import { apiHeaders, apiUrl } from '../lib/apiConfig'
import { absoluteUrl } from '../lib/router'
import { QUESTION_CSV_SAMPLE, parseQuestionCsv } from '../lib/questionCsv'
import type { CsvQuestionRow, QuestionCsvResult } from '../lib/questionCsv'
import { QuestionsApiError, exportRemoteQuestionsCsv, importRemoteQuestions } from '../lib/questionsApi'
import type { RemoteQuestion } from '../lib/questionsApi'
import type { BankQuestion, Topic } from '../questionnaireData'

const NEW_SUBTOPIC = '__new_subtopic__'

/** Admin: build a timed objective questionnaire from topics and subtopics. */
export function Admin() {
  const [topics, setTopics] = useAdminTopics()
  const [customQuestions, setCustomQuestions] = useAdminQuestions()
  const [dbQuestions] = useDbQuestions()
  const [saved, setSaved] = useQuestionnaires()
  const [draft, setDraft] = useAdminDraft()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [viewingId, setViewingId] = useState<string | null>(null)
  const [showAnswers, setShowAnswers] = useState(true)
  const [topicModal, setTopicModal] = useState(false)
  const [questionModal, setQuestionModal] = useState(false)
  const [importModal, setImportModal] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [remove, setRemove] = useState<Questionnaire | null>(null)
  const toast = useToast()

  // Share saved papers with the server so their candidate links open in any browser.
  // Also send them again when the tab regains focus, in case the server restarted.
  useEffect(() => {
    publishQuestionnaires(saved)
    const onFocus = () => publishQuestionnaires(saved)
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [saved])

  // Questions saved in the database on the API server join the local bank.
  useEffect(() => {
    void refreshDbQuestions()
  }, [])

  const bank = useMemo(() => allBankQuestions(customQuestions, dbQuestions), [customQuestions, dbQuestions])
  const available = useMemo(() => countAvailable(bank, draft.selected), [bank, draft.selected])
  const selectableTopics = useMemo(() => topics.filter((t) => t.subtopics.length > 0), [topics])
  const allSelected = selectableTopics.length > 0 && selectableTopics.every((t) => (draft.selected[t.id]?.length ?? 0) === t.subtopics.length)
  const toggleAll = () => {
    setDraft((d) => {
      if (allSelected) return { ...d, selected: {} }
      const selected: Record<string, string[]> = {}
      for (const t of selectableTopics) selected[t.id] = [...t.subtopics]
      return { ...d, selected }
    })
    setErrors({})
  }
  const selectedIds = selectedTopicIds(draft.selected)
  const viewing = viewingId ? (saved.find((q) => q.id === viewingId) ?? null) : null
  const perQuestion = draft.secondsPerQuestion ?? (draft.questionCount > 0 ? Math.round((draft.minutes * 60) / draft.questionCount) : 0)
  const topicName = (id: string) => topics.find((t) => t.id === id)?.name ?? id

  const update = (patch: Partial<BuilderDraft>) => {
    setDraft((d) => ({ ...d, ...patch }))
    setErrors({})
  }

  const setMinutes = (minutes: number) => {
    const seconds = draft.questionCount > 0 ? Math.round((minutes * 60) / draft.questionCount) : perQuestion
    update({ minutes, secondsPerQuestion: seconds })
  }

  const setPerQuestion = (seconds: number) => {
    const minutes = draft.questionCount > 0 ? Math.max(1, Math.ceil((seconds * draft.questionCount) / 60)) : draft.minutes
    update({ secondsPerQuestion: seconds, minutes })
  }

  const setQuestionCount = (count: number) => {
    const minutes = count > 0 && perQuestion > 0 ? Math.max(1, Math.ceil((perQuestion * count) / 60)) : draft.minutes
    update({ questionCount: count, minutes })
  }

  const toggleTopic = (topic: Topic) => {
    setDraft((d) => {
      const next = { ...d.selected }
      if ((next[topic.id]?.length ?? 0) > 0) delete next[topic.id]
      else next[topic.id] = [...topic.subtopics]
      return { ...d, selected: next }
    })
    setErrors({})
  }

  const toggleSubtopic = (topic: Topic, subtopic: string) => {
    setDraft((d) => {
      const current = d.selected[topic.id] ?? []
      const nextSubs = current.includes(subtopic) ? current.filter((s) => s !== subtopic) : [...current, subtopic]
      const next = { ...d.selected }
      if (nextSubs.length) next[topic.id] = topic.subtopics.filter((s) => nextSubs.includes(s))
      else delete next[topic.id]
      return { ...d, selected: next }
    })
    setErrors({})
  }

  const scrollToPaper = () => {
    window.setTimeout(() => {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      document.getElementById('paper')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    }, 80)
  }

  const create = (e: FormEvent) => {
    e.preventDefault()
    const errs = validateBuilder(draft, available)
    setErrors(errs)
    if (Object.keys(errs).length) return
    const questions = generateQuestions(draft.questionCount, draft.selected, topics, bank)
    const item: Questionnaire = {
      id: `qn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      title: draft.title.trim() || autoTitle(draft.selected, topics),
      minutes: draft.minutes,
      questionCount: questions.length,
      topicIds: selectedIds,
      questions,
      createdAt: new Date().toISOString(),
    }
    setSaved((list) => [item, ...list])
    setViewingId(item.id)
    setShowAnswers(true)
    toast(`Created “${item.title}” with ${plural(item.questions.length, 'question')}.`)
    scrollToPaper()
  }

  const viewPaper = (q: Questionnaire) => {
    setViewingId(q.id)
    setShowAnswers(true)
    scrollToPaper()
  }

  const copyLink = async (q: Questionnaire) => {
    const link = absoluteUrl(`/quiz/${q.id}`)
    try {
      await navigator.clipboard.writeText(link)
      toast('Candidate link copied.')
    } catch {
      toast(`Copy is blocked here. Open the candidate link and copy it from the address bar: ${link}`)
    }
  }

  const clear = () => {
    setDraft({ title: '', minutes: 30, questionCount: 10, secondsPerQuestion: 180, selected: {} })
    setErrors({})
  }

  const addTopic = (topic: Topic) => {
    setTopics((list) => [...list, topic])
    setTopicModal(false)
    toast(`Added ${topic.name}. Add a question so you can use it.`)
  }

  const addQuestion = (question: BankQuestion) => {
    setCustomQuestions((list) => [question, ...list])
    setTopics((list) => list.map((t) => (t.id === question.topicId && !t.subtopics.includes(question.subtopic) ? { ...t, subtopics: [...t.subtopics, question.subtopic] } : t)))
    setDraft((d) => {
      const current = d.selected[question.topicId] ?? []
      return { ...d, selected: { ...d.selected, [question.topicId]: [...new Set([...current, question.subtopic])] } }
    })
    setErrors({})
    setQuestionModal(false)
    toast(`Added a question on ${question.subtopic}. It is selected in your draft.`)
  }

  const importQuestions = (rows: CsvQuestionRow[], remote?: RemoteQuestion[]) => {
    // When the server took the import, its questions carry the AI ranks from the database.
    const items: Array<Pick<RemoteQuestion, 'topicName' | 'subtopic' | 'prompt' | 'options' | 'answer' | 'explanation' | 'rank'>> = remote ?? rows
    const nextTopics = topics.map((t) => ({ ...t, subtopics: [...t.subtopics] }))
    const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`
    const imported: BankQuestion[] = items.map((row, index) => {
      let topic = nextTopics.find((t) => t.name.toLowerCase() === row.topicName.toLowerCase())
      if (!topic) {
        let id = slugify(row.topicName) || `topic-${stamp}`
        let n = 2
        while (nextTopics.some((t) => t.id === id)) id = `${slugify(row.topicName) || `topic-${stamp}`}-${n++}`
        topic = { id, name: row.topicName, subtopics: [] }
        nextTopics.push(topic)
      }
      if (!topic.subtopics.some((s) => s.toLowerCase() === row.subtopic.toLowerCase())) topic.subtopics.push(row.subtopic)
      const subtopic = topic.subtopics.find((s) => s.toLowerCase() === row.subtopic.toLowerCase()) ?? row.subtopic
      return {
        id: `import-${stamp}-${index + 1}`,
        topicId: topic.id,
        subtopic,
        prompt: row.prompt,
        options: row.options,
        answer: row.answer,
        explanation: row.explanation,
        rank: row.rank,
      }
    })
    setTopics(nextTopics)
    setCustomQuestions((list) => [...imported, ...list])
    setDraft((d) => {
      const next = { ...d.selected }
      for (const q of imported) {
        const current = next[q.topicId] ?? []
        if (!current.includes(q.subtopic)) next[q.topicId] = [...current, q.subtopic]
      }
      return { ...d, selected: next }
    })
    setErrors({})
    setImportModal(false)
    if (remote) {
      void refreshDbQuestions()
      const ranked = remote.filter((q) => q.rankedBy === 'llm').length
      toast(
        ranked > 0
          ? `Imported ${plural(imported.length, 'question')}. AI ranked ${ranked} and saved all in the database.`
          : `Imported ${plural(imported.length, 'question')} and saved them in the database.`,
      )
    } else {
      toast(`Imported ${plural(imported.length, 'question')} in this browser only. The server did not answer, so the AI did not rank them.`)
    }
  }

  const exportBank = async () => {
    setExporting(true)
    try {
      const csv = await exportRemoteQuestionsCsv()
      const count = Math.max(0, csv.trim().split('\n').length - 1)
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `questions-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast(`Exported ${plural(count, 'question')} from the database.`)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not export the question bank.')
    } finally {
      setExporting(false)
    }
  }

  const confirmDelete = () => {
    if (!remove) return
    deleteQuestionnaire(remove.id)
    setSaved((list) => list.filter((x) => x.id !== remove.id))
    if (viewingId === remove.id) setViewingId(null)
    toast(`Deleted ${remove.title}.`)
    setRemove(null)
  }

  return (
    <Container wide className="py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-brand-text">Admin</p>
          <h1 className="mt-1 text-[32px] leading-tight font-normal tracking-[-0.025em]">Questionnaire builder</h1>
          <p className="mt-1 max-w-[700px] text-[15px] text-muted">Choose the time, the number of questions and the topics. Then generate an objective paper with an answer key and share the candidate link.</p>
        </div>
      </div>

      <CreateMgptLink />
      <MgptLive />

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <Card className="p-6">
          <form onSubmit={create} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-6">
            <CardHeader title="New questionnaire" sub="Your draft saves in this browser as you go" />

            <section className="grid gap-4" aria-labelledby="step-format">
              <div className="flex items-center gap-2.5">
                <span aria-hidden className="grid size-6 place-items-center rounded-[8px] bg-brand/12 text-[12.5px] font-semibold text-brand-text">1</span>
                <h2 id="step-format" className="text-[14px] font-medium">Time and number of questions</h2>
              </div>
              <Input label="Title" optional value={draft.title} onChange={(e) => update({ title: e.target.value })} placeholder="e.g. Senior backend screen" maxLength={80} error={errors.title} hint="Leave empty and we name it from the selected topics." />
              <div className="grid gap-5 sm:grid-cols-3">
                <Input
                  label="Total time (minutes)"
                  type="number"
                  min={5}
                  max={240}
                  step={1}
                  value={String(draft.minutes)}
                  onChange={(e) => setMinutes(Number(e.target.value))}
                  error={errors.minutes}
                  hint="Follows the time per question."
                />
                <Input
                  label="Time per question (sec)"
                  type="number"
                  min={30}
                  max={1440}
                  step={15}
                  value={String(perQuestion)}
                  onChange={(e) => setPerQuestion(Number(e.target.value))}
                  error={errors.secondsPerQuestion}
                  hint="Between 30 seconds and 24 minutes."
                />
                <Input
                  label="Number of questions"
                  type="number"
                  min={1}
                  max={50}
                  step={1}
                  value={String(draft.questionCount)}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  error={errors.questionCount}
                  hint="Between 1 and 50 objective questions."
                />
              </div>
            </section>

            <section className="grid gap-4" aria-labelledby="step-topics">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span aria-hidden className="grid size-6 place-items-center rounded-[8px] bg-brand/12 text-[12.5px] font-semibold text-brand-text">2</span>
                  <h2 id="step-topics" className="text-[14px] font-medium">Topics and subtopics</h2>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button variant="ghost" size="sm" icon={allSelected ? <X className="size-3.5" /> : <Check className="size-3.5" />} onClick={toggleAll} disabled={selectableTopics.length === 0}>
                    {allSelected ? 'Unselect all' : 'Select all'}
                  </Button>
                  <Button variant="ghost" size="sm" icon={<Upload className="size-3.5" />} onClick={() => setImportModal(true)}>
                    Import CSV
                  </Button>
                  <Button variant="ghost" size="sm" icon={<Download className="size-3.5" />} onClick={() => void exportBank()} disabled={exporting}>
                    {exporting ? 'Exporting…' : 'Export question bank'}
                  </Button>
                  <Button variant="ghost" size="sm" icon={<Plus className="size-3.5" />} onClick={() => setTopicModal(true)}>
                    Add topic
                  </Button>
                  <Button variant="ghost" size="sm" icon={<Plus className="size-3.5" />} onClick={() => setQuestionModal(true)}>
                    Add question
                  </Button>
                </div>
              </div>
              <p className="-mt-2 text-[13px] text-faint">Click a topic to select all its subtopics. Click a subtopic to add or remove it.</p>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {topics.map((topic) => {
                  const selectedSubs = draft.selected[topic.id] ?? []
                  const on = selectedSubs.length > 0
                  const topicTotal = bank.filter((q) => q.topicId === topic.id).length
                  return (
                    <div key={topic.id} className={cx('rounded-[14px] ring-1 ring-inset transition-colors', on ? 'bg-brand/6 ring-brand/40' : 'bg-surface-2 ring-line hover:ring-line-strong')}>
                      <button type="button" onClick={() => toggleTopic(topic)} aria-pressed={on} className="flex w-full items-center gap-3 rounded-[14px] px-3.5 py-3 text-left">
                        <span aria-hidden className={cx('grid size-5 shrink-0 place-items-center rounded-[6px] ring-1 ring-inset', on ? 'bg-brand text-on-brand ring-brand' : 'ring-line-strong')}>
                          {on && <Check className="size-3.5" strokeWidth={3} />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14.5px] font-medium">{topic.name}</span>
                          <span className="block text-[12.5px] text-muted">
                            {plural(topic.subtopics.length, 'subtopic')}, {plural(topicTotal, 'question')}
                          </span>
                        </span>
                        <span className="shrink-0 text-[12.5px] text-faint">{on ? `${selectedSubs.length} selected` : 'Select'}</span>
                      </button>
                      {on && (
                        <div className="flex flex-wrap gap-1.5 px-3.5 pb-3.5 pl-11">
                          {topic.subtopics.map((subtopic) => {
                            const subOn = selectedSubs.includes(subtopic)
                            const subCount = bank.filter((q) => q.topicId === topic.id && q.subtopic === subtopic).length
                            return (
                              <button
                                key={subtopic}
                                type="button"
                                onClick={() => toggleSubtopic(topic, subtopic)}
                                aria-pressed={subOn}
                                className={cx(
                                  'inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[13px] ring-1 ring-inset transition-colors',
                                  subOn ? 'bg-brand/12 text-brand-text ring-brand/35' : 'bg-black/3 text-muted ring-line-strong hover:text-fg',
                                )}
                              >
                                {subOn && <Check aria-hidden className="size-3" strokeWidth={3} />}
                                {subtopic}
                                <span className={subOn ? 'text-brand-text/70' : 'text-faint'}>{subCount}</span>
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[12px] bg-surface-2 px-3.5 py-3 text-[13.5px] ring-1 ring-inset ring-line">
                <ListChecks aria-hidden className="size-4 shrink-0 text-faint" />
                <span className="text-muted">
                  <span className="font-medium text-fg">{available}</span> {available === 1 ? 'question' : 'questions'} available for {selectedIds.length} selected {selectedIds.length === 1 ? 'topic' : 'topics'}
                </span>
                {draft.questionCount > 0 && available >= draft.questionCount && <span className="ml-auto font-medium text-brand-text">{draft.questionCount} will be picked</span>}
                {draft.questionCount > available && selectedIds.length > 0 && <span className="ml-auto font-medium text-amber">Need {draft.questionCount - available} more</span>}
              </div>
              {errors.topics && (
                <p role="alert" className="text-[13px] text-danger">
                  {errors.topics}
                </p>
              )}
            </section>

            <div className="flex flex-wrap justify-end gap-2 border-t pt-5">
              <Button variant="ghost" onClick={clear}>
                Clear
              </Button>
              <Button type="submit" icon={<Sparkles className="size-4" />}>
                Create questionnaire
              </Button>
            </div>
          </form>
        </Card>

        <div className="grid gap-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[17px] font-medium">Saved questionnaires</h2>
            <span className="text-[13px] text-muted">{plural(saved.length, 'paper')}</span>
          </div>
          {saved.length === 0 ? (
            <EmptyState icon={<ListChecks className="size-5" />} title="No questionnaires yet" body="Set a time and questions on the left, pick topics, then create your first paper." />
          ) : (
            saved.map((q) => {
              return (
                <Card key={q.id} className="p-5">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[16.5px] leading-snug font-medium">{q.title}</h3>
                      <p className="mt-0.5 text-[13.5px] text-muted">Created {formatDate(q.createdAt)}</p>
                    </div>
                    <IconButton size="sm" label={`Delete ${q.title}`} onClick={() => setRemove(q)}>
                      <Trash2 className="size-4" />
                    </IconButton>
                  </div>
                  <p className="mt-2 truncate text-[13px] text-muted">{q.topicIds.map(topicName).join(' · ')}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Badge>{plural(q.questions.length, 'question')}</Badge>
                    <Badge>
                      <Clock aria-hidden className="size-3" /> {q.minutes} min
                    </Badge>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button size="sm" icon={<Copy className="size-3.5" />} onClick={() => void copyLink(q)}>
                      Copy candidate link
                    </Button>
                    <ButtonLink href={`/quiz/${q.id}`} target="_blank" rel="noreferrer" variant="secondary" size="sm" icon={<ExternalLink className="size-3.5" />}>
                      Open candidate view
                    </ButtonLink>
                    <Button variant="secondary" size="sm" icon={<Eye className="size-3.5" />} onClick={() => viewPaper(q)}>
                      View paper
                    </Button>
                  </div>
                </Card>
              )
            })
          )}
        </div>
      </div>

      {viewing && (
        <Card id="paper" className="mt-6 scroll-mt-24 p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[12.5px] font-medium tracking-[0.08em] text-brand-text uppercase">Generated paper</p>
              <h2 className="mt-1 text-[24px] leading-tight font-normal tracking-[-0.02em] sm:text-[28px]">{viewing.title}</h2>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13.5px] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <ListChecks aria-hidden className="size-3.5" /> {plural(viewing.questions.length, 'question')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock aria-hidden className="size-3.5" /> {viewing.minutes} minutes
                </span>
                {viewing.questions.length > 0 && <span>{Math.round((viewing.minutes * 60) / viewing.questions.length)} sec per question</span>}
                <span>{viewing.topicIds.map(topicName).join(' · ')}</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" icon={showAnswers ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />} onClick={() => setShowAnswers((v) => !v)} aria-pressed={showAnswers}>
                {showAnswers ? 'Hide answer key' : 'Show answer key'}
              </Button>
              <Button variant="ghost" size="sm" icon={<X className="size-3.5" />} onClick={() => setViewingId(null)}>
                Close
              </Button>
            </div>
          </div>
          <div className="mt-5 grid gap-4">
            {viewing.questions.map((question, index) => (
              <Card as="article" key={question.id} className="p-5 sm:p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="grid size-7 place-items-center rounded-[9px] bg-black/6 text-[13px] font-medium text-muted tabular-nums">{index + 1}</span>
                  <Badge tone="brand">{question.topic}</Badge>
                  <Badge>{question.subtopic}</Badge>
                </div>
                <h3 className="mt-3 text-[16.5px] leading-snug font-medium text-fg">
                  <QuestionText text={question.prompt} />
                </h3>
                <ol className="mt-4 grid gap-2">
                  {question.options.map((option, optionIndex) => {
                    const correct = showAnswers && optionIndex === question.answer
                    return (
                      <li
                        key={optionIndex}
                        className={cx(
                          'flex items-start gap-3 rounded-[12px] px-3.5 py-2.5 text-[14.5px] ring-1 ring-inset',
                          correct ? 'bg-brand/8 text-fg ring-brand/40' : 'bg-surface-2 text-muted ring-line',
                        )}
                      >
                        <span aria-hidden className={cx('mt-px grid size-6 shrink-0 place-items-center rounded-[7px] text-[12.5px] font-medium', correct ? 'bg-brand text-on-brand' : 'bg-black/6 text-muted')}>
                          {LETTERS[optionIndex]}
                        </span>
                        <span className="min-w-0 flex-1 leading-relaxed">
                          <QuestionText text={option} />
                        </span>
                        {correct && (
                          <span className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-medium text-brand-text">
                            <CircleCheck aria-hidden className="size-4" /> Correct
                          </span>
                        )}
                      </li>
                    )
                  })}
                </ol>
                {showAnswers && (
                  <div className="mt-4 rounded-[12px] bg-raised/70 px-3.5 py-3 text-[13.5px] leading-relaxed text-muted ring-1 ring-inset ring-line">
                    <span className="font-medium text-brand-text">Why: </span>
                    <QuestionText text={question.explanation} />
                  </div>
                )}
              </Card>
            ))}
          </div>
        </Card>
      )}

      {topicModal && <AddTopicModal topics={topics} onClose={() => setTopicModal(false)} onAdd={addTopic} />}
      {questionModal && <AddQuestionModal topics={topics} initialTopicId={selectedIds[0] ?? topics[0]?.id ?? ''} onClose={() => setQuestionModal(false)} onAdd={addQuestion} />}
      {importModal && <ImportCsvModal topics={topics} bank={bank} onClose={() => setImportModal(false)} onImport={importQuestions} />}
      <Modal open={!!remove} onClose={() => setRemove(null)} title={`Delete ${remove?.title ?? 'this questionnaire'}?`} description="This removes the paper, its answer key and its candidate link. This cannot be undone.">
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRemove(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirmDelete}>
            Delete
          </Button>
        </div>
      </Modal>
    </Container>
  )
}

/** Issues a candidate-only MGPT link: admin sets the name, question count, and expiry (max 2 hours) server-side. */
function CreateMgptLink() {
  const toast = useToast()
  const [name, setName] = useState('')
  const [count, setCount] = useState(20)
  const [hours, setHours] = useState(2)
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)

  const create = async () => {
    setBusy(true)
    const id = `mgpt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    try {
      const res = await fetch(apiUrl(`/api/mgpt-config/${id}`), {
        method: 'PUT',
        headers: apiHeaders(true),
        body: JSON.stringify({ candidateName: name, questionCount: count, expiresInHours: hours }),
      })
      if (!res.ok) throw new Error(String(res.status))
      setLink(absoluteUrl(`/mgpt/${id}`))
    } catch {
      toast('Could not create the link. Check the API server.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="mt-6 p-5 sm:p-6">
      <CardHeader title="New MGPT link" sub="Each link is good for one candidate and expires on its own — up to 2 hours from creation." />
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Input label="Candidate name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Priya Sharma" />
        <Input label="Questions" type="number" min={5} max={40} value={count} onChange={(e) => setCount(Math.min(40, Math.max(5, Number(e.target.value) || 20)))} />
        <Input
          label="Valid for (hours, max 2)"
          type="number"
          min={0.5}
          max={2}
          step={0.5}
          value={hours}
          onChange={(e) => setHours(Math.min(2, Math.max(0.5, Number(e.target.value) || 2)))}
        />
      </div>
      <Button className="mt-3" onClick={create} disabled={busy}>
        Create link
      </Button>
      {link && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-[14px]">
          Send this to the candidate: <code className="rounded-[6px] bg-surface-2 px-2 py-0.5">{link}</code>
        </p>
      )}
    </Card>
  )
}

function AddTopicModal({ topics, onClose, onAdd }: { topics: Topic[]; onClose: () => void; onAdd: (topic: Topic) => void }) {
  const [name, setName] = useState('')
  const [subtopicText, setSubtopicText] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    const cleanName = name.trim()
    const subtopics = [...new Set(subtopicText.split(/[,\n]+/).map((s) => s.trim()).filter(Boolean))]
    if (cleanName.length < 2) errs.name = 'Enter a topic name with at least 2 characters.'
    else if (cleanName.length > 40) errs.name = 'Keep the topic name under 40 characters.'
    else if (topics.some((t) => t.name.toLowerCase() === cleanName.toLowerCase())) errs.name = 'A topic with this name already exists.'
    if (subtopics.length === 0) errs.subtopics = 'Add at least one subtopic.'
    else if (subtopics.length > 8) errs.subtopics = 'Add up to 8 subtopics at a time.'
    else if (subtopics.some((s) => s.length > 40)) errs.subtopics = 'Keep each subtopic under 40 characters.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    const base = slugify(cleanName) || `topic-${Date.now().toString(36)}`
    let id = base
    let n = 2
    while (topics.some((t) => t.id === id)) id = `${base}-${n++}`
    onAdd({ id, name: cleanName, subtopics })
  }

  return (
    <Modal open onClose={onClose} title="Add a topic" description="The new topic starts with no questions. Use “Add question” to fill it.">
      <form onSubmit={submit} noValidate className="grid gap-4">
        <Input label="Topic name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Kubernetes" error={errors.name} maxLength={40} />
        <Textarea
          label="Subtopics"
          value={subtopicText}
          onChange={(e) => setSubtopicText(e.target.value)}
          placeholder={'Pods and deployments\nServices and ingress\nScaling'}
          error={errors.subtopics}
          hint="Separate subtopics with commas or new lines, up to 8."
        />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" icon={<Plus className="size-4" />}>
            Add topic
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function AddQuestionModal({ topics, initialTopicId, onClose, onAdd }: { topics: Topic[]; initialTopicId: string; onClose: () => void; onAdd: (q: BankQuestion) => void }) {
  const initialTopic = topics.find((t) => t.id === initialTopicId) ?? topics[0]
  const [topicId, setTopicId] = useState(initialTopic?.id ?? '')
  const [subtopic, setSubtopic] = useState(initialTopic?.subtopics[0] ?? NEW_SUBTOPIC)
  const [newSubtopic, setNewSubtopic] = useState('')
  const [prompt, setPrompt] = useState('')
  const [options, setOptions] = useState(['', '', '', ''])
  const [answer, setAnswer] = useState(0)
  const [explanation, setExplanation] = useState('')
  const [rank, setRank] = useState(4)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const topic = topics.find((t) => t.id === topicId)

  const changeTopic = (nextId: string) => {
    const next = topics.find((t) => t.id === nextId)
    setTopicId(nextId)
    setSubtopic(next?.subtopics[0] ?? NEW_SUBTOPIC)
    setNewSubtopic('')
    setErrors({})
  }

  const setOption = (index: number, value: string) => setOptions((list) => list.map((o, i) => (i === index ? value : o)))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!topic) errs.topic = 'Choose a topic.'
    const cleanPrompt = prompt.trim()
    const cleanOptions = options.map((o) => o.trim())
    const cleanExplanation = explanation.trim()
    if (cleanPrompt.length < 8) errs.prompt = 'Write the question in at least 8 characters.'
    else if (cleanPrompt.length > 600) errs.prompt = 'Keep the question under 600 characters.'
    if (cleanOptions.some((o) => !o)) errs.options = 'Fill in all four options.'
    else if (new Set(cleanOptions.map((o) => o.toLowerCase())).size !== 4) errs.options = 'Each option must be different.'
    if (cleanExplanation.length < 8) errs.explanation = 'Add a short explanation for the answer key.'
    let chosenSubtopic = subtopic === NEW_SUBTOPIC ? newSubtopic.trim() : subtopic
    if (chosenSubtopic.length < 2) errs.subtopic = 'Choose a subtopic or enter a new name.'
    else if (chosenSubtopic.length > 40) errs.subtopic = 'Keep the subtopic name under 40 characters.'
    if (topic && chosenSubtopic) {
      const existing = topic.subtopics.find((s) => s.toLowerCase() === chosenSubtopic.toLowerCase())
      if (existing) chosenSubtopic = existing
    }
    setErrors(errs)
    if (Object.keys(errs).length || !topic) return
    onAdd({
      id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      topicId: topic.id,
      subtopic: chosenSubtopic,
      prompt: cleanPrompt,
      options: cleanOptions,
      answer,
      explanation: cleanExplanation,
      rank,
    })
  }

  return (
    <Modal open onClose={onClose} title="Add a question" description="Add your own objective question to any topic. It joins the bank right away." className="max-h-[90vh] max-w-2xl overflow-y-auto">
      <form onSubmit={submit} noValidate className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Topic"
            value={topicId}
            onChange={(e) => changeTopic(e.target.value)}
            error={errors.topic}
          >
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
          <Select label="Subtopic" value={subtopic} onChange={(e) => setSubtopic(e.target.value)} error={errors.subtopic}>
            {topic?.subtopics.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
            <option value={NEW_SUBTOPIC}>New subtopic…</option>
          </Select>
        </div>
        {subtopic === NEW_SUBTOPIC && <Input label="New subtopic name" value={newSubtopic} onChange={(e) => setNewSubtopic(e.target.value)} placeholder="e.g. Kubernetes networking" maxLength={40} />}
        <Textarea label="Question" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="What does the readiness probe control?" error={errors.prompt} maxLength={600} />
        <div className="grid gap-3">
          {LETTERS.map((letter, index) => (
            <Input key={letter} label={`Option ${letter}`} value={options[index] ?? ''} onChange={(e) => setOption(index, e.target.value)} maxLength={200} placeholder={index === 0 ? 'First option' : index === 1 ? 'Second option' : index === 2 ? 'Third option' : 'Fourth option'} />
          ))}
          {errors.options && (
            <p role="alert" className="text-[13px] text-danger">
              {errors.options}
            </p>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Correct answer" value={String(answer)} onChange={(e) => setAnswer(Number(e.target.value))}>
            {LETTERS.map((letter, index) => (
              <option key={letter} value={index}>
                Option {letter}
              </option>
            ))}
          </Select>
          <Textarea label="Explanation" value={explanation} onChange={(e) => setExplanation(e.target.value)} placeholder="Why this answer is right." error={errors.explanation} maxLength={600} className="min-h-11" />
        </div>
        <Select label="Difficulty rank" value={String(rank)} onChange={(e) => setRank(Number(e.target.value))} hint="1 is the easiest and 7 is the hardest. Used by the MGPT test.">
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <option key={n} value={n}>
              {n}
              {n === 7 ? ' (hardest)' : n === 1 ? ' (easiest)' : ''}
            </option>
          ))}
        </Select>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" icon={<Plus className="size-4" />}>
            Add question
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function ImportCsvModal({ topics, bank, onClose, onImport }: { topics: Topic[]; bank: BankQuestion[]; onClose: () => void; onImport: (rows: CsvQuestionRow[], remote?: RemoteQuestion[]) => void }) {
  const [fileName, setFileName] = useState('')
  const [result, setResult] = useState<QuestionCsvResult | null>(null)
  const [fileError, setFileError] = useState('')
  const [reading, setReading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [saveError, setSaveError] = useState('')
  const validRows = result?.rows.filter((row) => row.errors.length === 0) ?? []

  const onFile = async (file: File | null | undefined) => {
    setResult(null)
    setFileError('')
    setSaveError('')
    setFileName(file?.name ?? '')
    if (!file) return
    if (!/\.csv$/i.test(file.name)) {
      setFileError('Choose a .csv file. In Excel, use Save As, then choose CSV.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setFileError('Keep the CSV under 5 MB.')
      return
    }
    setReading(true)
    try {
      const parsed = parseQuestionCsv(await file.text(), topics, bank)
      setResult(parsed)
      setFileError(parsed.fileError ?? '')
    } catch {
      setFileError('Could not read the file. Save it again as CSV and try once more.')
    } finally {
      setReading(false)
    }
  }

  const downloadSample = () => {
    const url = URL.createObjectURL(new Blob([QUESTION_CSV_SAMPLE], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'question-import-sample.csv'
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (validRows.length === 0 || saving) return
    setSaveError('')
    setSaving(true)
    setProgress({ done: 0, total: validRows.length })
    try {
      // The server ranks rows without a rank with AI, then saves them in Postgres.
      const { questions } = await importRemoteQuestions(validRows, (done, total) => setProgress({ done, total }))
      onImport(validRows, questions)
    } catch (err) {
      if (err instanceof QuestionsApiError && err.offline && err.saved === 0) {
        // Local dev or offline: keep the old browser-only import.
        onImport(validRows)
        return
      }
      if (err instanceof QuestionsApiError && err.saved > 0) {
        // The saved rows join the bank, so the next upload of the same file skips them.
        void refreshDbQuestions()
        setSaveError(`${err.message} Close this window and upload the same file again. Saved questions are skipped.`)
        return
      }
      setSaveError(err instanceof Error ? err.message : 'Could not import the questions. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open onClose={onClose} title="Import questions from CSV" description="Add many objective questions at once, with a preview before anything is saved." className="max-h-[90vh] max-w-2xl overflow-y-auto">
      <form onSubmit={submit} noValidate className="grid gap-4">
        <div className="grid gap-2.5">
          <p className="text-[14px] leading-relaxed text-muted">Use 7 columns in this order:</p>
          <code className="block rounded-[10px] bg-surface-2 px-3 py-2.5 font-mono text-[12.5px] leading-relaxed text-muted ring-1 ring-inset ring-line">Topic, Question, Choice 1, Choice 2, Choice 3, Choice 4, Right answer</code>
          <ul className="grid list-disc gap-1.5 pl-5 text-[13.5px] leading-relaxed text-muted marker:text-faint">
            <li>Right answer: use A-D, 1-4, or the exact text of one choice.</li>
            <li>
              Subtopic: write <span className="text-fg">Java &gt; Multithreading</span>. A plain topic name goes to the General subtopic.
            </li>
            <li>New topics and subtopics are created automatically.</li>
            <li>The first row can be a header. It is skipped automatically.</li>
            <li>Rank: add an optional 8th column with a number from 1 (easiest) to 7 (hardest). With no Rank column, the AI sets the rank when you import.</li>
            <li>Imported questions are saved in the database. Use “Export question bank” to download them for another machine.</li>
          </ul>
          <div>
            <Button variant="ghost" size="sm" icon={<Download className="size-3.5" />} onClick={downloadSample} className="-ml-2">
              Download sample CSV
            </Button>
          </div>
        </div>

        <label
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            void onFile(e.dataTransfer.files?.[0])
          }}
          className={cx(
            'flex cursor-pointer flex-col items-center justify-center rounded-[14px] border border-dashed px-4 py-6 text-center transition-colors',
            dragging ? 'border-brand/60 bg-brand/6' : 'border-line-strong hover:bg-black/3',
          )}
        >
          <Upload aria-hidden className="size-5 text-brand-text" />
          <span className="mt-2 text-[14px] font-medium">{reading ? 'Reading file…' : fileName || 'Choose a CSV file'}</span>
          <span className="mt-1 text-[12.5px] text-muted">Click to browse, or drop a .csv here. Up to 2000 rows and 5 MB.</span>
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0]
              void onFile(file)
              e.target.value = ''
            }}
          />
        </label>

        {fileError && (
          <p role="alert" className="text-[13.5px] text-danger">
            {fileError}
          </p>
        )}

        {saveError && (
          <p role="alert" className="text-[13.5px] text-danger">
            {saveError}
          </p>
        )}

        {saving && progress.total > 0 && (
          <div className="grid gap-1.5" role="status" aria-live="polite">
            <div className="flex items-center justify-between gap-2 text-[13px] text-muted">
              <span>Ranking with AI and saving to the database…</span>
              <span className="tabular-nums">
                {progress.done} of {progress.total}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-black/8">
              <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }} />
            </div>
          </div>
        )}

        {result && result.rows.length > 0 && (
          <div className="grid gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{fileName}</Badge>
              <Badge tone={result.validCount > 0 ? 'brand' : 'neutral'}>{result.validCount} ready to import</Badge>
              {result.invalidCount > 0 && <Badge tone="danger">{result.invalidCount} with errors</Badge>}
            </div>
            <ul aria-label="CSV preview" className="scrollbar-thin max-h-[240px] overflow-y-auto rounded-[12px] bg-surface-2 p-2 ring-1 ring-inset ring-line">
              {result.rows.map((row) => {
                const ok = row.errors.length === 0
                return (
                  <li key={row.row} className="flex items-start gap-2.5 rounded-[10px] px-2.5 py-2 text-[13.5px]">
                    {ok ? <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-text" /> : <CircleX aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />}
                    <div className="min-w-0 flex-1">
                      <p className="leading-snug text-fg">
                        <span className="text-faint">Row {row.row}: </span>
                        {row.prompt || '(empty question)'}
                      </p>
                      <p className="mt-0.5 text-[12.5px] text-muted">
                        {row.topicName || 'No topic'}
                        {row.subtopic ? ` > ${row.subtopic}` : ''}
                        {ok ? `, answer ${LETTERS[row.answer]}, rank ${row.hasRank ? row.rank : 'set by AI'}` : ''}
                      </p>
                      {!ok && (
                        <p className="mt-1 text-[12.5px] leading-snug text-danger">
                          {row.errors.join(' ')}
                        </p>
                      )}
                    </div>
                    <span className="sr-only">{ok ? 'Ready to import' : 'Has errors'}</span>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" icon={<Upload className="size-4" />} disabled={validRows.length === 0 || reading || saving}>
            {saving ? `Saving ${progress.done} of ${progress.total}…` : `Import ${plural(validRows.length, 'question')}`}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
