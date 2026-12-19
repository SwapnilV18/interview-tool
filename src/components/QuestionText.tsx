/** Renders `code` spans in question and option text without a markdown parser. */
export function QuestionText({ text, className }: { text: string; className?: string }) {
  const parts = text.split(/(`[^`]+`)/g)
  return (
    <span className={className}>
      {parts.map((part, i) =>
        part.length > 2 && part.startsWith('`') && part.endsWith('`') ? (
          <code key={i} className="rounded-[5px] bg-black/7 px-1 py-0.5 font-mono text-[0.9em] text-fg">
            {part.slice(1, -1)}
          </code>
        ) : (
          part
        ),
      )}
    </span>
  )
}
