import { FINISHED, isActive } from "@/features/broadcasts/broadcastQueries"
import type { Broadcast } from "@/lib/api"

export function broadcastWhen(b: Broadcast) {
  if (b.state === "scheduled") return b.scheduled_at
  if (FINISHED.includes(b.state)) return b.finished_at ?? b.started_at ?? b.updated_at
  if (isActive(b)) return b.started_at ?? b.scheduled_at ?? b.updated_at
  return b.updated_at
}
