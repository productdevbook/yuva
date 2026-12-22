import type { ReportZone } from "@/features/reports/data"
import type { components } from "@/lib/schema.gen"

export type HourCell = components["schemas"]["ReportHourCell"]

const LEVELS = 5

const FIRST: Record<ReportZone["week_start"], number> = { monday: 1, saturday: 6, sunday: 7 }

export function hourGrid(
  cells: HourCell[],
  weekStart: ReportZone["week_start"],
  pick: (cell: HourCell) => number | undefined
) {
  const values = cells.map(pick).filter((v) => v !== undefined)
  const max = Math.max(0, ...values)
  const level = (value?: number) =>
    value === undefined ? 0 : Math.max(1, Math.ceil((value / Math.max(1, max)) * LEVELS))
  const rows = Array.from({ length: 7 }, (_, i) => {
    const weekday = ((FIRST[weekStart] - 1 + i) % 7) + 1
    return {
      weekday,
      cells: cells
        .filter((c) => c.weekday === weekday)
        .toSorted((a, b) => a.hour - b.hour)
        .map((c) => ({ ...c, level: level(pick(c)) })),
    }
  })
  return { rows, max, measured: values.length > 0 }
}

const STEPS: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  Home: [0, -24],
  End: [0, 24],
}

export function stepIn(at: { row: number; hour: number }, key: string, rtl: boolean) {
  const step = STEPS[key]
  if (!step) return undefined
  const across = rtl && key.startsWith("Arrow") ? -step[1] : step[1]
  const within = (n: number, last: number) => Math.min(last, Math.max(0, n))
  return { row: within(at.row + step[0], 6), hour: within(at.hour + across, 23) }
}
