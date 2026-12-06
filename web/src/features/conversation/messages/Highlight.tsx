const dotted = /[İIı]/

export function foldText(text: string) {
  let out = ""
  for (const ch of text) {
    const low = dotted.test(ch) ? "i" : ch.toLowerCase()
    out += low.length === ch.length ? low : ch
  }
  return out
}

export function Highlight({ text, query }: { text: string; query?: string }) {
  const q = query?.trim() ? foldText(query.trim()) : ""
  if (!q) return <>{text}</>
  const folded = foldText(text)
  const parts: React.ReactNode[] = []
  let from = 0
  for (let at = folded.indexOf(q); at >= 0; at = folded.indexOf(q, at + q.length)) {
    parts.push(text.slice(from, at))
    parts.push(
      <mark key={at} className="rounded-sm bg-warning/35 text-inherit" data-testid="find-hit">
        {text.slice(at, at + q.length)}
      </mark>
    )
    from = at + q.length
  }
  parts.push(text.slice(from))
  return <>{parts}</>
}
