import { baseSubject } from "@/features/conversation/messages/context"
import { DAY_ID } from "@/features/conversation/messages/day"
import type { Message } from "@/lib/api"

const GROUP_MS = 5 * 60_000

export type Row =
  | { key: string; kind: "message"; m: Message; first: boolean; last: boolean }
  | { key: string; kind: "events"; items: Message[] }
  | { key: string; kind: "day"; iso: string }
  | { key: string; kind: "imported" }
  | { key: string; kind: "fold" }

export function isLetter(m: Message) {
  return m.kind === "message" && !m.draft && !m.redacted_at && (!!m.email || !!m.html)
}

export function authorKey(m: Message) {
  const a = m.author
  return `${a.type}:${a.member_id ?? a.contact_id ?? a.api_key_id ?? m.imported_author?.address ?? ""}:${m.sent_by?.member_id ?? ""}`
}

const groupable = (m: Message) => m.kind === "message" && !m.draft && !m.redacted_at && !isLetter(m)

function continues(a: Message | undefined, b: Message) {
  if (!a || !groupable(a) || !groupable(b) || authorKey(a) !== authorKey(b)) return false
  return (
    Math.abs(Date.parse(b.created_at) - Date.parse(a.created_at)) < GROUP_MS &&
    new Date(a.created_at).toDateString() === new Date(b.created_at).toDateString()
  )
}

const quietEvent = (m: Message) =>
  m.kind === "event" && !m.redacted_at && m.event?.type !== "rated" && m.event?.type !== "broadcast_reply"

function addMessage(rows: Row[], m: Message, first = true, last = true) {
  const before = rows.at(-1)
  if (!quietEvent(m)) rows.push({ key: m.id, kind: "message", m, first, last })
  else if (before?.kind === "events") before.items.push(m)
  else rows.push({ key: m.id, kind: "events", items: [m] })
}

export function chatRows(items: Message[], feedbackId?: string): Row[] {
  const rows: Row[] = []
  let day = ""
  items.forEach((m, i) => {
    const before = items[i - 1]
    if (before?.imported_at && !m.imported_at) rows.push({ key: "imported-end", kind: "imported" })
    const today = new Date(m.created_at).toDateString()
    if (today !== day) rows.push({ key: `${DAY_ID}${today}`, kind: "day", iso: m.created_at })
    day = today
    const next = items[i + 1]
    addMessage(rows, m, before?.id === feedbackId || !continues(before, m), !next || !continues(m, next))
  })
  return rows
}

export function letterRows(items: Message[], hidden: Set<string> | null): Row[] {
  const rows: Row[] = []
  let folded = false
  items.forEach((m, i) => {
    if (hidden?.has(m.id)) {
      if (!folded) rows.push({ key: "letters-fold", kind: "fold" })
      folded = true
      return
    }
    if (items[i - 1]?.imported_at && !m.imported_at) rows.push({ key: "imported-end", kind: "imported" })
    addMessage(rows, m)
  })
  return rows
}

export function middleOf(items: Message[], letters: Message[]) {
  const from = items.indexOf(letters[1])
  const to = items.indexOf(letters[letters.length - 2])
  return new Set(
    items
      .slice(from, to + 1)
      .filter((m) => m.kind !== "note" && !m.draft)
      .map((m) => m.id)
  )
}

export function changedSubjects(items: Message[], title: string) {
  const changed = new Map<string, string>()
  let previous = baseSubject(title)
  for (const m of items) {
    const subject = m.kind === "message" && !m.draft ? m.email?.subject?.trim() : undefined
    if (!subject) continue
    if (baseSubject(subject) !== previous) changed.set(m.id, subject)
    previous = baseSubject(subject)
  }
  return changed
}
