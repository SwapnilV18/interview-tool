import type { BankQuestion, Topic } from '../questionnaireData'
import { readStore, useStored, writeStore } from './storage'

/*
  MGPT: Machine Graded Performance Test.
  An adaptive objective test over the question bank. Every bank question has a
  rank from 1 (easiest) to 7 (hardest). The test starts at rank 1. A right
  answer moves the next question one rank up. A wrong answer moves it one rank
  down. The test ends after 20 questions, or earlier when the learner answers
  a rank 7 question correctly.
*/

export const MGPT_RANK_COUNT = 7
export const MGPT_LENGTH = 20

export type MgptStep = {
  question: BankQuestion
  topic: string
  rank: number
  chosen: number
  correct: boolean
  skipped?: boolean
}

export type MgptCurrent = {
  question: BankQuestion
  topic: string
  rank: number
}

export type MgptSession = {
  /** Unique attempt id. It links the candidate's browser to the live view. */
  id: string
  candidateName: string
  startedAt: number
  steps: MgptStep[]
  current: MgptCurrent | null
  /** Highest rank answered correctly so far. */
  highest: number
  finishedAt: number | null
  /** How many scored (non-skipped) answers this candidate's link is configured for. */
  targetLength: number
}

/** Safety valve: skipping can't stall a test forever. */
const MAX_EXTRA_FOR_SKIPS = 10

const STORE_KEY = 'mgpt:session'
const EMPTY: MgptSession | null = null

export const useMgptSession = () => useStored<MgptSession | null>(STORE_KEY, EMPTY)

export function rankOf(q: BankQuestion): number {
  const n = Math.round(Number(q.rank ?? 4))
  if (!Number.isFinite(n)) return 4
  return Math.min(MGPT_RANK_COUNT, Math.max(1, n))
}

export function rankLabel(rank: number): string {
  if (rank <= 1) return 'Starter'
  if (rank === 2) return 'Basic'
  if (rank === 3) return 'Developing'
  if (rank === 4) return 'Competent'
  if (rank === 5) return 'Strong'
  if (rank === 6) return 'Advanced'
  return 'Expert'
}

/**
 * Picks the next question near the target rank. It prefers an exact rank
 * match and a topic that the test has not asked yet, then falls back to the
 * nearest rank that still has an unused question.
 */
export function pickQuestion(bank: BankQuestion[], topics: Topic[], target: number, steps: MgptStep[]): MgptCurrent | null {
  const asked = new Set(steps.map((s) => s.question.id))
  const askedTopics = new Set(steps.map((s) => s.question.topicId))
  const topicName = new Map(topics.map((t) => [t.id, t.name]))
  const pool = bank.filter((q) => !asked.has(q.id))
  if (pool.length === 0) return null

  for (let delta = 0; delta < MGPT_RANK_COUNT; delta++) {
    for (const rank of delta === 0 ? [target] : [target - delta, target + delta]) {
      if (rank < 1 || rank > MGPT_RANK_COUNT) continue
      const matches = pool.filter((q) => rankOf(q) === rank)
      if (matches.length === 0) continue
      const fresh = matches.filter((q) => !askedTopics.has(q.topicId))
      const choices = fresh.length > 0 ? fresh : matches
      const question = choices[Math.floor(Math.random() * choices.length)]!
      return { question, topic: topicName.get(question.topicId) ?? question.topicId, rank }
    }
  }
  return null
}

export function startMgpt(candidateName: string, bank: BankQuestion[], topics: Topic[], targetLength: number = MGPT_LENGTH): MgptSession {
  const current = pickQuestion(bank, topics, 1, [])
  return {
    id: `mgpt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    candidateName: candidateName.trim(),
    startedAt: Date.now(),
    steps: [],
    current,
    highest: 0,
    finishedAt: current ? null : Date.now(),
    targetLength,
  }
}

function advance(session: MgptSession, bank: BankQuestion[], topics: Topic[], step: MgptStep, nextTarget: number): MgptSession {
  const steps = [...session.steps, step]
  const answered = steps.filter((s) => !s.skipped).length
  const highest = step.correct ? Math.max(session.highest, step.rank) : session.highest
  const mastered = step.correct && step.rank === MGPT_RANK_COUNT
  const outOfRoom = steps.length >= session.targetLength + MAX_EXTRA_FOR_SKIPS
  const done = mastered || answered >= session.targetLength || outOfRoom
  const next = done ? null : pickQuestion(bank, topics, nextTarget, steps)
  return {
    ...session,
    steps,
    highest,
    current: next,
    finishedAt: done || !next ? Date.now() : null,
  }
}

/** Grades the answer, moves the target rank, and picks the next question. */
export function answerMgpt(session: MgptSession, bank: BankQuestion[], topics: Topic[], chosen: number): MgptSession {
  if (!session.current || session.finishedAt) return session
  const { question, topic, rank } = session.current
  const correct = chosen === question.answer
  const step: MgptStep = { question, topic, rank, chosen, correct }
  return advance(session, bank, topics, step, correct ? Math.min(MGPT_RANK_COUNT, rank + 1) : Math.max(1, rank - 1))
}

/** Skipping doesn't count toward the candidate's target: it pulls in one more question at the same rank. */
export function skipMgpt(session: MgptSession, bank: BankQuestion[], topics: Topic[]): MgptSession {
  if (!session.current || session.finishedAt) return session
  const { question, topic, rank } = session.current
  const step: MgptStep = { question, topic, rank, chosen: -1, correct: false, skipped: true }
  return advance(session, bank, topics, step, rank)
}

export type MgptResult = {
  correct: number
  total: number
  percent: number
  highest: number
  mastered: boolean
}

export function mgptResult(session: MgptSession): MgptResult {
  const scored = session.steps.filter((s) => !s.skipped)
  const correct = scored.filter((s) => s.correct).length
  return {
    correct,
    total: scored.length,
    percent: scored.length > 0 ? Math.round((correct / scored.length) * 100) : 0,
    highest: session.highest,
    mastered: scored.some((s) => s.correct && s.rank === MGPT_RANK_COUNT),
  }
}

export function clearMgpt() {
  writeStore(STORE_KEY, null)
}

export function readMgpt(): MgptSession | null {
  return readStore<MgptSession | null>(STORE_KEY, null)
}
