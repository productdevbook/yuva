import type { Availability } from "@/lib/api"
import { cn } from "@/lib/utils"

export const RELEASES_URL = "https://useyuva.com/releases"

export function statusClass(a: Availability, live: boolean) {
  if (a === "away") return "bg-warning"
  return live ? "bg-success" : "bg-faint"
}

export function WorkspaceMark({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-5 shrink-0 place-items-center rounded-md bg-brand-solid text-tiny font-medium text-primary-foreground uppercase",
        className
      )}
    >
      {Array.from(name.trim())[0] ?? ""}
    </span>
  )
}
