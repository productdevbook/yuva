import { memo, useDeferredValue } from "react"

import { spots } from "@/features/settings/ai/spots"
import { cn } from "@/lib/utils"

const TEXT =
  "col-start-1 row-start-1 min-w-0 px-4 py-3 font-sans text-base leading-6 break-words whitespace-pre-wrap [unicode-bidi:plaintext] md:text-sm md:leading-6"
const EMPTY_LINE = "\u200b"

const Line = memo(function Line({ text, locale }: { text: string; locale: string }) {
  const parts: React.ReactNode[] = []
  let at = 0
  for (const [start, end] of spots(text, locale)) {
    parts.push(
      text.slice(at, start),
      <mark key={start} className="rounded-xs bg-warn/25 box-decoration-clone text-transparent">
        {text.slice(start, end)}
      </mark>
    )
    at = end
  }
  return (
    <span>
      {parts}
      {text.slice(at)}
      {"\n"}
    </span>
  )
})

export function MarkedArea({
  value,
  locale,
  readOnly,
  onChange,
  ...area
}: { value: string; locale: string; onChange: (value: string) => void } & Omit<
  React.ComponentProps<"textarea">,
  "value" | "onChange" | "className"
>) {
  const shown = useDeferredValue(value)
  return (
    <div className="grid min-h-full">
      <div aria-hidden dir="auto" className={cn(TEXT, "pointer-events-none text-transparent select-none")}>
        {shown.split("\n").map((line, i) => (
          <Line key={i} text={line} locale={locale} />
        ))}
        {EMPTY_LINE}
      </div>
      <textarea
        {...area}
        dir="auto"
        value={value}
        readOnly={readOnly}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        className={cn(TEXT, "resize-none overflow-hidden bg-transparent outline-none")}
      />
    </div>
  )
}
