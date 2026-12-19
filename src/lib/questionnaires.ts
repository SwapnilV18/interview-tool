import { useEffect, useState } from 'react'

import { DEFAULT_TOPICS, QUESTION_BANK } from '../questionnaireData'
import type { BankQuestion, Topic } from '../questionnaireData'
import { apiHeaders, apiUrl } from './apiConfig'
import { fetchRemoteQuestions } from './questionsApi'
import type { RemoteQuestion } from './questionsApi'
import { readStore, useStored, writeStore } from './storage'

/*
  The admin questionnaire builder and the candidate page share this module.
  Local state lives under `codetrial:` in localStorage, and the paper is
  mirrored to the Worker (`/api/quiz/:id`) so a candidate link works in any
  browser that can reach the server.
*/

export type PaperQuestion = {
  id: string
  topicId: string
  topic: string
  subtopic: string
  prompt: string
  options: string[]
  answer: number
  explanation: string
}

export type Questionnaire = {
  id: string
  title: string
  minutes: number
  questionCount: number
  topicIds: string[]
  questions: PaperQuestion[]
  createdAt: string
}

export type BuilderDraft = {
  title: string
  minutes: number
  questionCount: number
  /** Time allowed for each question, in seconds. Optional for old saved drafts. */
  secondsPerQuestion?: number
  /** Topic id -> selected subtopics. A missing or empty list means unselected. */
  selected: Record<string, string[]>
}

export type QuizSession = {
  candidateName: string
  startedAt: number
  current: number
  answers: Record<string, number>
  submittedAt: number | null
}

export const LETTERS = ['A', 'B', 'C', 'D']

const allSubtopics = (topicId: string) => DEFAULT_TOPICS.find((t) => t.id === topicId)?.subtopics ?? []

export const DEFAULT_ADMIN_DRAFT: BuilderDraft = {
  title: '',
  minutes: 30,
  questionCount: 10,
  secondsPerQuestion: 180,
  selected: {
    java: allSubtopics('java'),
    spring: allSubtopics('spring'),
  },
}

export const useAdminTopics = () => useStored<Topic[]>('admin:topics', DEFAULT_TOPICS)
export const useAdminQuestions = () => useStored<BankQuestion[]>('admin:questions', [])
/** Questions saved in the database by the API server. */
export const useDbQuestions = () => useStored<BankQuestion[]>('db:questions', [])
export const useQuestionnaires = () => useStored<Questionnaire[]>('questionnaires', [])
export const useAdminDraft = () => useStored<BuilderDraft>('admin:draft', DEFAULT_ADMIN_DRAFT)
export const useQuizSessions = () => useStored<Record<string, QuizSession>>('quiz-sessions', {})

export const slugify = (text: string) =>
  text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

/** Fisher-Yates shuffle on a copy. */
export function shuffle<T>(items: T[]): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/** Questions that match the selected topics and subtopics. */
export function matchingQuestions(questions: BankQuestion[], selected: Record<string, string[]>): BankQuestion[] {
  return questions.filter((q) => (selected[q.topicId] ?? []).includes(q.subtopic))
}

export function countAvailable(questions: BankQuestion[], selected: Record<string, string[]>): number {
  return matchingQuestions(questions, selected).length
}

export function selectedTopicIds(selected: Record<string, string[]>): string[] {
  return Object.keys(selected).filter((id) => (selected[id]?.length ?? 0) > 0)
}

/**
 * Picks questions evenly across the selected topics and subtopics, shuffles
 * their order, and shuffles the options while keeping the right answer linked
 * to the correct text.
 */
export function generateQuestions(count: number, selected: Record<string, string[]>, topics: Topic[], questions: BankQuestion[]): PaperQuestion[] {
  const topicById = new Map(topics.map((t) => [t.id, t]))
  const topicPools = selectedTopicIds(selected)
    .map((topicId) => {
      const subs = selected[topicId] ?? []
      const bySubtopic = new Map(subs.map((subtopic) => [subtopic, shuffle(questions.filter((q) => q.topicId === topicId && q.subtopic === subtopic))]))
      const pool: BankQuestion[] = []
      let drew = true
      while (drew) {
        drew = false
        for (const subtopic of subs) {
          const next = bySubtopic.get(subtopic)?.shift()
          if (next) {
            pool.push(next)
            drew = true
          }
        }
      }
      return pool
    })
    .filter((pool) => pool.length > 0)

  const picked: BankQuestion[] = []
  while (picked.length < count) {
    let drew = false
    for (const pool of topicPools) {
      if (picked.length >= count) break
      const next = pool.shift()
      if (next) {
        picked.push(next)
        drew = true
      }
    }
    if (!drew) break
  }

  return shuffle(picked).map((q, index) => {
    const correctText = q.options[q.answer]!
    const options = shuffle(q.options)
    return {
      id: `pq-${index + 1}-${q.id}`,
      topicId: q.topicId,
      topic: topicById.get(q.topicId)?.name ?? q.topicId,
      subtopic: q.subtopic,
      prompt: q.prompt,
      options,
      answer: options.indexOf(correctText),
      explanation: q.explanation,
    }
  })
}

export function autoTitle(selected: Record<string, string[]>, topics: Topic[]): string {
  const names = topics.filter((t) => (selected[t.id]?.length ?? 0) > 0).map((t) => t.name)
  if (names.length === 0) return 'Questionnaire'
  if (names.length === 1) return `${names[0]} questionnaire`
  if (names.length === 2) return `${names[0]} and ${names[1]} questionnaire`
  return `${names[0]}, ${names[1]} + ${names.length - 2} more`
}

export function validateBuilder(draft: BuilderDraft, available: number) {
  const errors: Record<string, string> = {}
  if (!Number.isFinite(draft.minutes) || draft.minutes < 5 || draft.minutes > 240) errors.minutes = 'Choose a total time between 5 and 240 minutes.'
  if (draft.secondsPerQuestion !== undefined && (!Number.isFinite(draft.secondsPerQuestion) || draft.secondsPerQuestion < 30 || draft.secondsPerQuestion > 1440)) {
    errors.secondsPerQuestion = 'Choose a time between 30 seconds and 24 minutes per question.'
  }
  if (draft.title.trim().length > 80) errors.title = 'Keep the title under 80 characters.'
  if (!Number.isFinite(draft.questionCount) || draft.questionCount < 1 || draft.questionCount > 50) {
    errors.questionCount = 'Choose between 1 and 50 questions.'
  } else if (selectedTopicIds(draft.selected).length === 0) {
    errors.topics = 'Select at least one topic and one subtopic.'
  } else if (available < draft.questionCount) {
    errors.questionCount = `Only ${available} ${available === 1 ? 'question is' : 'questions are'} available for this selection. Select more subtopics or lower the number.`
  } else if (!errors.minutes && draft.minutes * 60 < draft.questionCount * 30) {
    errors.minutes = 'Allow at least 30 seconds per question. Raise the time or reduce the number of questions.'
  }
  return errors
}

/*
  Server mirror. Writes update localStorage first, then send to the Worker.
  `pending` lets the poller skip a merge while a local write is in flight.
*/
let pending = 0

async function sendJson(method: string, path: string, data?: unknown) {
  pending++
  try {
    await fetch(apiUrl(path), { method, headers: apiHeaders(data !== undefined), body: data === undefined ? undefined : JSON.stringify(data) })
  } catch {
    /* Offline: the local copy still works. */
  } finally {
    pending--
  }
}

/** Shares a paper with the server so its candidate link works in other browsers. */
export function publishQuestionnaire(q: Questionnaire) {
  void sendJson('PUT', `/api/quiz/${q.id}`, q)
}

export function publishQuestionnaires(list: Questionnaire[]) {
  for (const q of list) publishQuestionnaire(q)
}

export function deleteQuestionnaire(id: string) {
  void sendJson('DELETE', `/api/quiz/${id}`)
}

/**
 * Polls the Worker for the paper and merges it into localStorage. The
 * candidate page calls it. Returns true once the first server check has
 * finished, so the page can wait instead of showing "not found" while the
 * reply is on its way. If the server has lost the paper (for example after a
 * restart), the local copy is sent again.
 */
export function useQuestionnaireSync(id: string) {
  const [checked, setChecked] = useState(false)
  useEffect(() => {
    let stopped = false
    const tick = async () => {
      if (pending > 0) return
      try {
        const res = await fetch(apiUrl(`/api/quiz/${id}`))
        if (stopped) return
        if (res.status === 404) {
          const local = readStore<Questionnaire[]>('questionnaires', []).find((x) => x.id === id)
          if (local) publishQuestionnaire(local)
          setChecked(true)
          return
        }
        if (!res.ok) {
          setChecked(true)
          return
        }
        const data = (await res.json()) as { questionnaire?: Questionnaire }
        if (stopped) return
        if (data.questionnaire) {
          const q = data.questionnaire
          const list = readStore<Questionnaire[]>('questionnaires', [])
          if (!list.some((x) => x.id === q.id)) writeStore('questionnaires', [...list, q])
        }
        setChecked(true)
      } catch {
        /* Offline: keep using the local copy. */
        setChecked(true)
      }
    }
    void tick()
    const timer = window.setInterval(tick, 1200)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [id])
  return checked
}

/* Candidate session helpers. Each write replaces one map entry and notifies subscribers. */

export function startQuizSession(id: string, candidateName: string) {
  const all = readStore<Record<string, QuizSession>>('quiz-sessions', {})
  if (all[id]) return
  all[id] = { candidateName: candidateName.trim(), startedAt: Date.now(), current: 0, answers: {}, submittedAt: null }
  writeStore('quiz-sessions', all)
}

export function answerQuizQuestion(id: string, questionId: string, option: number) {
  const all = readStore<Record<string, QuizSession>>('quiz-sessions', {})
  const session = all[id]
  if (!session || session.submittedAt) return
  all[id] = { ...session, answers: { ...session.answers, [questionId]: option } }
  writeStore('quiz-sessions', all)
}

export function setQuizCurrent(id: string, current: number) {
  const all = readStore<Record<string, QuizSession>>('quiz-sessions', {})
  const session = all[id]
  if (!session || session.submittedAt) return
  all[id] = { ...session, current }
  writeStore('quiz-sessions', all)
}

export function submitQuizSession(id: string) {
  const all = readStore<Record<string, QuizSession>>('quiz-sessions', {})
  const session = all[id]
  if (!session || session.submittedAt) return
  all[id] = { ...session, submittedAt: Date.now() }
  writeStore('quiz-sessions', all)
}

export function scoreQuiz(questionnaire: Questionnaire, session: QuizSession) {
  const correct = questionnaire.questions.filter((q) => session.answers[q.id] === q.answer).length
  const answered = questionnaire.questions.filter((q) => session.answers[q.id] !== undefined).length
  return { correct, answered, total: questionnaire.questions.length, percent: questionnaire.questions.length ? Math.round((correct / questionnaire.questions.length) * 100) : 0 }
}

/** Turns database rows into app bank questions. */
export function remoteToBankQuestions(remote: RemoteQuestion[]): BankQuestion[] {
  return remote.map((q) => ({
    id: `db-${q.id}`,
    topicId: slugify(q.topicName) || 'general',
    subtopic: q.subtopic || 'General',
    rank: q.rank,
    prompt: q.prompt,
    options: q.options,
    answer: q.answer,
    explanation: q.explanation || '',
  }))
}

/** Loads the questions stored in the database into the local cache. Returns null when the server is not reachable. */
export async function refreshDbQuestions(): Promise<BankQuestion[] | null> {
  const remote = await fetchRemoteQuestions()
  if (!remote) return null
  const list = remoteToBankQuestions(remote)
  writeStore('db:questions', list)
  return list
}

const bankKey = (q: BankQuestion) => `${q.topicId}\u0000${q.subtopic}\u0000${q.prompt}`.toLowerCase()

/** Built-in questions, the admin's own additions and the database questions. Duplicates are dropped. */
export function allBankQuestions(custom: BankQuestion[], remote: BankQuestion[] = []) {
  const seen = new Set<string>()
  const out: BankQuestion[] = []
  for (const q of [...QUESTION_BANK, ...custom, ...remote]) {
    const key = bankKey(q)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(q)
  }
  return out
}
