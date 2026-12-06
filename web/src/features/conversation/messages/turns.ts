import type { Message } from "@/lib/api"

export function withoutTurns(items: Message[]) {
  let status = "open"
  return items.filter((m) => {
    if (m.kind !== "event" || m.event?.type !== "status_changed") return true
    const from = status
    status = m.event.status ?? "open"
    return status !== "pending" && !(status === "open" && from === "pending")
  })
}
