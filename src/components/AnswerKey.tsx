import { getAnyProblem } from '../data'
import type { Problem, Question } from '../data'

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']

const javaLabel = (p: Problem) => (p.lang === 'java' ? (p.javaVersion ?? 'Java') : 'JavaScript')

/** Admin-only answer for one question: the right choice, the model solution or the written model answer. */
export function AnswerKey({ q, className }: { q: Question; className?: string }) {
  const p = q.problemId ? getAnyProblem(q.problemId) : null
  return (
    <section aria-label="Answer key" className={`grid gap-2 rounded-[14px] bg-white p-4 ring-1 ring-inset ring-line ${className ?? ''}`}>
      <p className="text-[12px] font-semibold tracking-wide text-brand-text uppercase">Answer key · admin only</p>
      {q.choices ? (
        <>
          <ol className="grid gap-1.5">
            {q.choices.map((choice, i) => (
              <li
                key={i}
                className={
                  i === q.answer
                    ? 'rounded-[10px] bg-brand/8 px-3 py-2 font-mono text-[12.5px] leading-5 text-fg ring-1 ring-inset ring-brand/40'
                    : 'rounded-[10px] bg-surface-2 px-3 py-2 font-mono text-[12.5px] leading-5 text-muted ring-1 ring-inset ring-line'
                }
              >
                <span className="mr-2 font-sans font-medium">{LETTERS[i]}</span>
                {choice}
                {i === q.answer && <span className="ml-2 font-sans text-[12px] font-medium text-brand-text">Right answer</span>}
              </li>
            ))}
          </ol>
          {q.explanation && <p className="text-[13.5px] leading-relaxed text-muted">{q.explanation}</p>}
        </>
      ) : p ? (
        <>
          <p className="text-[13px] font-medium text-fg">Model solution ({javaLabel(p)})</p>
          <pre className="scrollbar-thin max-h-[360px] overflow-auto rounded-[12px] bg-surface-2 p-3 font-mono text-[12px] leading-5 text-fg ring-1 ring-inset ring-line">{p.solution}</pre>
          <p className="text-[13px] text-muted">
            {p.tests.length} tests in the harness. {p.lang === 'java' ? 'The candidate sees every test.' : `The candidate sees ${p.tests.filter((t) => !t.hidden).length} of them; the hidden tests stay in the browser.`}
          </p>
        </>
      ) : q.review ? (
        <>
          <p className="text-[13px] font-medium text-fg">Problems and fixes</p>
          <ol className="grid gap-3">
            {q.review.map((r, i) => (
              <li key={r.title} className="grid gap-2.5 rounded-[12px] bg-surface-2 p-3.5 ring-1 ring-inset ring-line">
                <p className="text-[14.5px] leading-snug font-medium text-fg">
                  <span className="mr-1.5 font-semibold text-brand-text">Problem {i + 1}.</span>
                  {r.title}
                </p>
                <div>
                  <p className="text-[11.5px] font-semibold tracking-wide text-[#7f1d1d] uppercase">Code with the problem</p>
                  <pre className="scrollbar-thin mt-1 overflow-auto rounded-[10px] bg-[#fceceb] p-3 font-mono text-[12px] leading-5 text-[#7f1d1d] ring-1 ring-inset ring-[#f0c9c6]"><code>{r.problem}</code></pre>
                </div>
                <div>
                  <p className="text-[11.5px] font-semibold tracking-wide text-[#14532d] uppercase">Right code</p>
                  <pre className="scrollbar-thin mt-1 overflow-auto rounded-[10px] bg-[#edf7ee] p-3 font-mono text-[12px] leading-5 text-[#14532d] ring-1 ring-inset ring-[#c6e3ca]"><code>{r.fix}</code></pre>
                </div>
                <div>
                  <p className="text-[11.5px] font-semibold tracking-wide text-faint uppercase">Why</p>
                  <p className="mt-1 text-[13.5px] leading-relaxed text-muted">{r.explanation}</p>
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : q.answerText ? (
        <>
          <p className="text-[13px] font-medium text-fg">Model answer</p>
          <p className="rounded-[12px] bg-surface-2 px-3.5 py-3 text-[14px] leading-relaxed whitespace-pre-wrap text-muted ring-1 ring-inset ring-line">{q.answerText}</p>
        </>
      ) : (
        <p className="text-[13.5px] text-muted">No answer key for this question yet.</p>
      )}
    </section>
  )
}
