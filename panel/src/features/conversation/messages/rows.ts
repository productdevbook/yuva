import { baseSubject } from "@/features/conversation/messages/context"
import type { Message } from "@/lib/api"

export const DAY_ID = "day:"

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

const DESIGNED = /<(?:table|img|style|center|iframe|svg|video|hr|blockquote|h[1-6])\b|\s(?:background|bgcolor)\s*=/i

export function isWide(m: Message) {
  if (!isLetter(m)) return false
  if (m.design) return true
  return !!m.html && (!m.body.trim() || DESIGNED.test(m.html))
}

const groupable = (m: Message) => m.kind === "message" && !m.draft && !m.redacted_at && !isWide(m)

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

export function chatRows(items: Message[], feedbackId?: string, hidden: Set<string> | null = null): Row[] {
  const rows: Row[] = []
  let day = ""
  let folded = false
  let before: Message | undefined
  items.forEach((m, i) => {
    if (hidden?.has(m.id)) {
      if (!folded) rows.push({ key: "letters-fold", kind: "fold" })
      folded = true
      before = undefined
      return
    }
    if (items[i - 1]?.imported_at && !m.imported_at) rows.push({ key: "imported-end", kind: "imported" })
    const today = new Date(m.created_at).toDateString()
    if (today !== day) rows.push({ key: `${DAY_ID}${today}`, kind: "day", iso: m.created_at })
    day = today
    const next = items[i + 1]
    addMessage(
      rows,
      m,
      before?.id === feedbackId || !continues(before, m),
      !next || hidden?.has(next.id) || !continues(m, next)
    )
    before = m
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
