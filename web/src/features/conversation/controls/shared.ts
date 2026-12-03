import type { Priority } from "@/lib/api"

export const priorityClass: Record<Priority, string> = {
  urgent: "text-destructive",
  high: "text-brand",
  normal: "text-faint",
  low: "text-faint",
}
