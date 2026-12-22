import type { BusinessHoursClosure } from "@/lib/api"
import { dayLabel, monthDayLabel } from "@/lib/zones"

export const MAX_CLOSURES = 100
const MAX_DAYS = 366
const MAX_YEARLY_DAYS = 31
const DAY = 86_400_000

export type ClosureDraft = Required<BusinessHoursClosure>
export type ClosureProblem = "empty" | "backwards" | "long" | "yearlyLong"

export function closureDraft(c?: BusinessHoursClosure): ClosureDraft {
  return { from: c?.from ?? "", to: c?.to ?? "", yearly: c?.yearly ?? false, name: c?.name ?? "" }
}

export function closureProblem({ from, to, yearly }: ClosureDraft): ClosureProblem | undefined {
  if (!from || !to) return "empty"
  const days = (Date.parse(to) - Date.parse(from)) / DAY + 1
  if (days < 1) return "backwards"
  if (days > MAX_DAYS) return "long"
  if (yearly && days > MAX_YEARLY_DAYS) return "yearlyLong"
}

export function closureRows(list: BusinessHoursClosure[]) {
  const seen = new Map<string, number>()
  return list
    .map((closure, at) => {
      const id = Object.values(closureDraft(closure)).join("|")
      const nth = seen.get(id) ?? 0
      seen.set(id, nth + 1)
      return { closure, at, key: `${id}|${nth}` }
    })
    .sort((a, b) => a.closure.from.localeCompare(b.closure.from))
}

export function closureDays({ from, to, yearly }: BusinessHoursClosure, locale: string) {
  const label = yearly ? monthDayLabel : dayLabel
  return from === to ? label(from, locale) : `${label(from, locale)} – ${label(to, locale)}`
}
