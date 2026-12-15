import type { Message, MessageUnsubscribe } from "@/lib/api"

export function canUnsubscribe(m: Message) {
  const u = m.email?.unsubscribe
  return m.direction === "in" && !!u?.one_click && !u.unsubscribed_at
}

function parse(address: string | undefined, protocols: string[]) {
  if (!address || !URL.canParse(address)) return undefined
  const url = new URL(address)
  return protocols.includes(url.protocol) ? url : undefined
}

export function leaveLink(u: MessageUnsubscribe) {
  const page = parse(u.url, ["https:", "http:"])
  if (page) return { href: page.href, label: page.hostname, mail: false }
  const mailto = parse(u.mailto, ["mailto:"])
  if (!mailto) return undefined
  let label = mailto.pathname
  try {
    label = decodeURIComponent(label)
  } catch {
    // A malformed escape is shown as the sender wrote it.
  }
  return { href: mailto.href, label, mail: true }
}
