import { useMemo, useState } from 'react'
import { Maximize2 } from 'lucide-react'

import { cx } from '../lib/cx'
import { Button } from './Button'
import { Modal } from './Modal'

type Kind = 'add' | 'del' | 'hunk' | 'file' | 'meta' | 'ctx'

type DiffLine = { text: string; kind: Kind }

function parseDiff(code: string): DiffLine[] {
  return code.split('\n').map((text) => {
    let kind: Kind = 'ctx'
    if (text.startsWith('diff --git') || text.startsWith('+++') || text.startsWith('---')) kind = 'file'
    else if (text.startsWith('@@')) kind = 'hunk'
    else if (text.startsWith('index ')) kind = 'meta'
    else if (text.startsWith('+')) kind = 'add'
    else if (text.startsWith('-')) kind = 'del'
    return { text, kind }
  })
}

const TONE: Record<Kind, string> = {
  add: 'bg-[#edf7ee] text-[#14532d]',
  del: 'bg-[#fceceb] text-[#7f1d1d]',
  hunk: 'bg-[#edf1f7] font-medium text-[#334e68]',
  file: 'bg-black/6 font-semibold text-fg',
  meta: 'text-faint',
  ctx: 'text-fg',
}

function DiffLines({ lines }: { lines: DiffLine[] }) {
  return (
    <code className="block w-max min-w-full py-2">
      {lines.map((l, i) => (
        <span key={i} className={cx('block px-4', TONE[l.kind])}>
          {l.text || ' '}
        </span>
      ))}
    </code>
  )
}

/** What the code must do, for code review questions. Shown above the diff in every view. */
function Requirements({ items }: { items: string[] }) {
  return (
    <div className="mb-3 rounded-[12px] bg-surface-2 p-4 ring-1 ring-inset ring-line">
      <p className="text-[13.5px] font-medium text-fg">What the code must do</p>
      <ol className="mt-2 grid list-decimal gap-1.5 pl-5 text-[14px] leading-relaxed text-muted marker:font-medium marker:text-faint">
        {items.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ol>
    </div>
  )
}

/** A unified diff with line colors and two sizes: a tall inline box and a near full-screen reader. */
export function DiffView({
  code,
  title,
  requirements,
  className,
}: {
  code: string
  title: string
  requirements?: string[]
  className?: string
}) {
  const lines = useMemo(() => parseDiff(code), [code])
  const [big, setBig] = useState(false)
  const hasReq = !!requirements && requirements.length > 0
  return (
    <div className={className}>
      {hasReq && <Requirements items={requirements} />}
      <div className="overflow-hidden rounded-[12px] bg-surface-2 ring-1 ring-inset ring-line">
        <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-1.5">
          <span className="text-[13px] font-medium text-fg">
            Code to review <span className="font-normal text-faint">({lines.length} lines)</span>
          </span>
          <Button size="sm" variant="ghost" icon={<Maximize2 aria-hidden className="size-3.5" />} onClick={() => setBig(true)}>
            Bigger view
          </Button>
        </div>
        <pre className="scrollbar-thin max-h-[420px] overflow-auto font-mono text-[12.5px] leading-5">
          <DiffLines lines={lines} />
        </pre>
      </div>
      <Modal
        open={big}
        onClose={() => setBig(false)}
        title={title}
        description={`Code to review, ${lines.length} lines. Scroll to see the full diff.`}
        className="flex max-h-[94vh] max-w-7xl flex-col overflow-hidden"
      >
        <div className="flex min-h-0 flex-1 flex-col">
          {hasReq && <Requirements items={requirements} />}
          <div className="scrollbar-thin min-h-0 flex-1 overflow-auto rounded-[12px] bg-surface-2 ring-1 ring-inset ring-line">
            <pre className="font-mono text-[13px] leading-6 sm:text-[14.5px] sm:leading-7">
              <DiffLines lines={lines} />
            </pre>
          </div>
        </div>
      </Modal>
    </div>
  )
}
