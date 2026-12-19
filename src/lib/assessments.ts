import { useEffect, useState } from 'react'

import { QUESTIONS } from '../data'
import type { Question } from '../data'
import type { Assessment } from './store'
import { apiHeaders, apiUrl } from './apiConfig'
import { readStore, useStored, writeStore } from './storage'

/*
  The assessment builder and the candidate test page share this module. The
  saved assessment stays in localStorage and is mirrored to the Worker
  (`/api/assessments/:id`) so its link opens in any browser that can reach the
  server.
*/

export type AssessmentSession = {
  candidateName: string
  startedAt: number
  answers: Record<string, string>
  submittedAt: number | null
}

export const useAssessmentSessions = () => useStored<Record<string, AssessmentSession>>('assessment-sessions', {})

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

/** Shares an assessment with the server so its candidate link works in other browsers. */
export function publishAssessment(a: Assessment) {
  void sendJson('PUT', `/api/assessments/${a.id}`, a)
}

export function publishAssessments(list: Assessment[]) {
  for (const a of list) publishAssessment(a)
}

export function deleteAssessment(id: string) {
  void sendJson('DELETE', `/api/assessments/${id}`)
}

/**
 * Polls the Worker for the assessment and merges it into localStorage. Returns
 * true once the first server check has finished, so the page can wait instead
 * of showing "not found" while the reply is on its way. If the server has lost
 * the assessment (for example after a restart), the local copy is sent again.
 */
export function useAssessmentSync(id: string) {
  const [checked, setChecked] = useState(false)
  useEffect(() => {
    let stopped = false
    const tick = async () => {
      if (pending > 0) return
      try {
        const res = await fetch(apiUrl(`/api/assessments/${id}`))
        if (stopped) return
        if (res.status === 404) {
          const local = readStore<Assessment[]>('assessments', []).find((x) => x.id === id)
          if (local) publishAssessment(local)
          setChecked(true)
          return
        }
        if (!res.ok) {
          setChecked(true)
          return
        }
        const data = (await res.json()) as { assessment?: Assessment }
        if (stopped) return
        if (data.assessment) {
          const a = data.assessment
          const list = readStore<Assessment[]>('assessments', [])
          if (!list.some((x) => x.id === a.id)) writeStore('assessments', [...list, a])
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

/** Copies assessments saved by the admin in another browser or device into this browser. */
export async function syncAssessmentsFromServer() {
  try {
    const res = await fetch(apiUrl('/api/assessments'), { headers: apiHeaders(false) })
    if (!res.ok) return
    const data = (await res.json()) as { assessments?: Assessment[] }
    if (!Array.isArray(data.assessments)) return
    const list = readStore<Assessment[]>('assessments', [])
    const known = new Set(list.map((x) => x.id))
    const added = data.assessments.filter((a) => a && typeof a.id === 'string' && typeof a.name === 'string' && Array.isArray(a.questionIds) && !known.has(a.id))
    if (added.length) writeStore('assessments', [...added, ...list])
  } catch {
    /* Offline: keep the local list. */
  }
}

/** The library questions of an assessment, in order. Unknown ids are skipped. */
export function assessmentQuestions(a: Assessment): Question[] {
  return a.questionIds.map((qid) => QUESTIONS.find((q) => q.id === qid)).filter((q): q is Question => !!q)
}

/** Minutes a question gets in this test. The library value applies when the admin did not set one. */
export function questionMinutes(a: { minutesByQuestion?: Record<string, number> }, q: Question): number {
  const m = a.minutesByQuestion?.[q.id]
  return typeof m === 'number' && Number.isFinite(m) && m >= 1 ? Math.round(m) : q.minutes
}

/** Total minutes the questions of an assessment need. */
export function neededMinutes(a: { minutesByQuestion?: Record<string, number>; questionIds: string[] }): number {
  return a.questionIds.reduce((n, qid) => {
    const q = QUESTIONS.find((x) => x.id === qid)
    return n + (q ? questionMinutes(a, q) : 0)
  }, 0)
}

/* Candidate session helpers. Each write replaces one map entry and notifies subscribers. */

export function startAssessmentSession(id: string, candidateName: string) {
  const all = readStore<Record<string, AssessmentSession>>('assessment-sessions', {})
  if (all[id]) return
  all[id] = { candidateName: candidateName.trim(), startedAt: Date.now(), answers: {}, submittedAt: null }
  writeStore('assessment-sessions', all)
}

export function answerAssessmentQuestion(id: string, questionId: string, answer: string) {
  const all = readStore<Record<string, AssessmentSession>>('assessment-sessions', {})
  const session = all[id]
  if (!session || session.submittedAt) return
  all[id] = { ...session, answers: { ...session.answers, [questionId]: answer.slice(0, 5000) } }
  writeStore('assessment-sessions', all)
}

export function submitAssessmentSession(id: string) {
  const all = readStore<Record<string, AssessmentSession>>('assessment-sessions', {})
  const session = all[id]
  if (!session || session.submittedAt) return
  all[id] = { ...session, submittedAt: Date.now() }
  writeStore('assessment-sessions', all)
}
