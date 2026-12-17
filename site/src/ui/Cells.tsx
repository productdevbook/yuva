import { clsx } from "clsx"

interface Props {
  items: { term: string; text: string }[]
  cols?: 2 | 3 | 4
  numbered?: boolean
  mono?: boolean
}

export default function Cells({ items, cols = 4, numbered = false, mono = false }: Props) {
  const grid = {
    2: "sm:grid-cols-2",
    3: "md:grid-cols-3",
    4: "sm:grid-cols-2 lg:grid-cols-4",
  }
  return (
    <ul className={clsx("grid gap-px border-t border-rule bg-rule", grid[cols])}>
      {items.map((item) => (
        <li key={item.term} className="min-w-0 bg-paper px-5 py-6 sm:px-8">
          {numbered && (
            <span className="mb-3 block font-mono text-xs text-brand" aria-hidden="true">
              {item.term}
            </span>
          )}
          {!numbered && (
            <span className={clsx("block font-semibold tracking-tight", mono && "font-mono text-sm text-brand")}>
              {item.term}
            </span>
          )}
          <span className={clsx("block text-sm leading-relaxed text-ink-soft", !numbered && "mt-2")}>{item.text}</span>
        </li>
      ))}
    </ul>
  )
}
