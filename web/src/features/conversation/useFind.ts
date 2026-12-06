import { useState } from "react"

import { foldText } from "@/features/conversation/messages/Highlight"
import type { Message } from "@/lib/api"

export function useFind(items: Message[]) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [at, setAt] = useState(-1)
  const q = open ? foldText(query.trim()) : ""
  const hits = q ? items.filter((m) => (m.kind === "message" || m.kind === "note") && foldText(m.body).includes(q)) : []
  const index = hits.length === 0 ? -1 : at < 0 || at >= hits.length ? hits.length - 1 : at
  return {
    open,
    query,
    searching: q !== "",
    index,
    count: hits.length,
    mark: q ? { query: query.trim(), current: hits[index]?.id } : undefined,
    start: () => {
      setOpen(true)
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>("[data-testid=find-input]")?.select())
    },
    close: () => {
      setOpen(false)
      setQuery("")
      setAt(-1)
    },
    change: (value: string) => {
      setQuery(value)
      setAt(-1)
    },
    step: (d: 1 | -1) => {
      if (hits.length > 0) setAt((index + d + hits.length) % hits.length)
    },
  }
}

export type Find = ReturnType<typeof useFind>
