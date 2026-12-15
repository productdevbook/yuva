import type { Message } from "@/lib/api"

export function isPrinted(m: Message) {
  return m.kind === "message" && !m.draft
}

export function isTeamOnly(m: Message) {
  return (m.kind === "note" || m.kind === "forward") && !m.draft
}
