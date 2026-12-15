import type { Contact, ConversationParticipant, Message } from "@/lib/api"

export function addressesOf(m: Message) {
  const e = m.email
  if (!e) return []
  return [...(m.direction === "in" ? [e.from] : []), ...e.to, ...(e.cc ?? [])].map((a) => a.toLowerCase())
}

export function copiedOnReply(people: ConversationParticipant[]) {
  return people.filter((p) => p.status === "active" && p.role === "cc").map((p) => p.email)
}

export function leftOut(
  people: ConversationParticipant[],
  m: Message | undefined,
  contact: Pick<Contact, "emails"> | undefined,
  isOwn: (address: string) => boolean,
  cc: string[]
) {
  const known = new Set(people.map((p) => p.email.toLowerCase()))
  const customer = contact?.emails.map((a) => a.toLowerCase()) ?? []
  const copied = new Set(cc.map((a) => a.toLowerCase()))
  const suggested = people.filter((p) => p.status === "suggested" && p.role === "cc").map((p) => p.email.toLowerCase())
  const imported = m?.imported_at
    ? addressesOf(m).filter((a) => !known.has(a) && !customer.includes(a) && !isOwn(a))
    : []
  return [...new Set([...suggested, ...imported])].filter((a) => !copied.has(a))
}
