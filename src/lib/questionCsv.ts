import type { BankQuestion, Topic } from '../questionnaireData'

/*
  Parse and validate admin CSV imports. Expected columns:
  Topic, Question, Choice 1, Choice 2, Choice 3, Choice 4, Right answer
  and an optional 8th column: Rank (1 = easiest to 7 = hardest, default 4).

  Topic may be "Java" (goes to the General subtopic) or "Java > Multithreading".
  Right answer may be A-D, 1-4, or the exact text of one choice. A header row is
  optional and is skipped when the first two cells are Topic and Question.
*/

export type CsvQuestionRow = {
  /** Record number in the file, including the header row. */
  row: number
  topicName: string
  subtopic: string
  prompt: string
  options: string[]
  answer: number
  explanation: string
  /** Rank from the 8th column. The default 4 when the file has no Rank column. */
  rank: number
  /** True when the CSV row has its own Rank value. False rows are ranked by AI on import. */
  hasRank: boolean
  errors: string[]
}

export type QuestionCsvResult = {
  rows: CsvQuestionRow[]
  validCount: number
  invalidCount: number
  headerSkipped: boolean
  fileError?: string
}

const GENERAL = 'General'

export const QUESTION_CSV_HEADER = 'Topic,Question,Choice 1,Choice 2,Choice 3,Choice 4,Right answer'

export const QUESTION_CSV_SAMPLE = [
  QUESTION_CSV_HEADER,
  '"Java > Multithreading","Which method starts a new thread in Java?","start()","run()","execute()","begin()",A',
  '"Kubernetes > Pods","Which object keeps a set of Pod replicas running?","Deployment","ReplicaSet","ConfigMap","Ingress",B',
].join('\n')

/** RFC 4180-style CSV parser: quoted fields, commas and newlines inside quotes, and doubled quotes. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
      continue
    }
    if (ch === '"' && field === '') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (inQuotes) throw new Error('Unclosed quote in CSV.')
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

function isHeaderRow(row: string[]) {
  const first = row[0]?.trim().toLowerCase() ?? ''
  const second = row[1]?.trim().toLowerCase() ?? ''
  return first === 'topic' && /question|prompt/.test(second)
}

function splitTopic(raw: string, topics: Topic[]) {
  const exact = topics.find((t) => t.name.toLowerCase() === raw.toLowerCase())
  if (exact) return { topicName: exact.name, subtopic: GENERAL }

  let parts: string[]
  if (raw.includes('>')) parts = raw.split('>')
  else if (raw.includes('::')) parts = raw.split('::')
  else if (raw.includes(' - ')) parts = raw.split(' - ')
  else if (raw.includes(' / ')) parts = raw.split(' / ')
  else if (raw.includes(':')) parts = raw.split(':')
  else parts = [raw]

  const clean = parts.map((p) => p.trim()).filter(Boolean)
  if (clean.length < 2) return { topicName: clean[0] ?? '', subtopic: GENERAL }

  const rawTopic = clean[0]!
  let rawSubtopic = clean.slice(1).join(' > ')
  const topic = topics.find((t) => t.name.toLowerCase() === rawTopic.toLowerCase())
  if (topic) {
    const existingSubtopic = topic.subtopics.find((s) => s.toLowerCase() === rawSubtopic.toLowerCase())
    rawSubtopic = existingSubtopic ?? rawSubtopic
  }
  return { topicName: topic?.name ?? rawTopic, subtopic: rawSubtopic }
}

function resolveAnswer(raw: string, options: string[]): number {
  const clean = raw.trim()
  if (/^[A-Da-d]$/.test(clean)) return clean.toUpperCase().charCodeAt(0) - 65
  if (/^[1-4]$/.test(clean)) return Number(clean) - 1
  return options.findIndex((o) => o.toLowerCase() === clean.toLowerCase())
}

export function parseQuestionCsv(input: string, topics: Topic[], existing: BankQuestion[]): QuestionCsvResult {
  let parsedRows: string[][]
  try {
    parsedRows = parseCsv(input)
  } catch {
    return { rows: [], validCount: 0, invalidCount: 0, headerSkipped: false, fileError: 'A quoted field is not closed. Check the quotes around commas or line breaks.' }
  }
  const allRows = parsedRows.filter((row) => row.some((cell) => cell.trim() !== ''))
  if (allRows.length === 0) return { rows: [], validCount: 0, invalidCount: 0, headerSkipped: false, fileError: 'The CSV has no rows.' }

  const headerSkipped = isHeaderRow(allRows[0]!)
  const dataRows = headerSkipped ? allRows.slice(1) : allRows
  if (dataRows.length === 0) return { rows: [], validCount: 0, invalidCount: 0, headerSkipped, fileError: 'The CSV has a header but no question rows.' }
  if (dataRows.length > 2000) return { rows: [], validCount: 0, invalidCount: 0, headerSkipped, fileError: `This file has ${dataRows.length} rows. Import up to 2000 questions at a time.` }

  const topicNameById = new Map(topics.map((t) => [t.id, t.name]))
  const seen = new Set(existing.map((q) => `${topicNameById.get(q.topicId) ?? q.topicId}\t${q.subtopic}\t${q.prompt}`.toLowerCase()))

  const rows: CsvQuestionRow[] = dataRows.map((cells, index) => {
    const row = index + (headerSkipped ? 2 : 1)
    const errors: string[] = []
    if (cells.length !== 7 && cells.length !== 8) errors.push(`Expected 7 columns (plus an optional 8th Rank column) but found ${cells.length}.`)

    const rawTopic = (cells[0] ?? '').trim()
    const prompt = (cells[1] ?? '').trim()
    const options = [2, 3, 4, 5].map((i) => (cells[i] ?? '').trim())
    const rawAnswer = (cells[6] ?? '').trim()
    const rawRank = (cells[7] ?? '').trim()
    const hasRank = rawRank !== ''
    let rank = 4
    if (hasRank) {
      const n = Number(rawRank)
      if (!Number.isInteger(n) || n < 1 || n > 7) errors.push('Rank must be a whole number from 1 to 7.')
      else rank = n
    }
    const { topicName, subtopic } = splitTopic(rawTopic, topics)

    if (!rawTopic) errors.push('Topic is empty.')
    if (!prompt) errors.push('Question is empty.')
    else if (prompt.length > 600) errors.push('Keep the question under 600 characters.')

    if (options.some((o) => !o)) errors.push('All four choices are required.')
    else {
      if (options.some((o) => o.length > 200)) errors.push('Keep each choice under 200 characters.')
      if (new Set(options.map((o) => o.toLowerCase())).size !== 4) errors.push('All four choices must be different.')
    }

    let answer = -1
    if (!rawAnswer) errors.push('Right answer is empty.')
    else if (!options.some((o) => !o)) {
      answer = resolveAnswer(rawAnswer, options)
      if (answer < 0) errors.push('Right answer must be A-D, 1-4, or match one of the choices.')
    }

    if (errors.length === 0) {
      const key = `${topicName}\t${subtopic}\t${prompt}`.toLowerCase()
      if (seen.has(key)) errors.push('This question is already in the bank or earlier in this file.')
      else seen.add(key)
    }

    return {
      row,
      topicName,
      subtopic,
      prompt,
      options,
      answer,
      explanation: answer >= 0 ? `The correct answer is “${options[answer]}”.` : '',
      rank,
      hasRank,
      errors,
    }
  })

  const validCount = rows.filter((r) => r.errors.length === 0).length
  return { rows, validCount, invalidCount: rows.length - validCount, headerSkipped }
}
