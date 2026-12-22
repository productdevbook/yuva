import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Choices } from "@/components/Choices"
import { ListError } from "@/components/ListError"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Card, CardBody } from "@/features/reports/Card"
import { downloadReportHours, useReportHours, useReportZone } from "@/features/reports/data"
import { Download } from "@/features/reports/Download"
import { hourGrid, stepIn, type HourCell } from "@/features/reports/hours"
import type { ReportPeriod } from "@/features/reports/period"
import { formatSpan } from "@/lib/format"
import { cn } from "@/lib/utils"

const MEASURES = ["conversations", "first"] as const
type Measure = (typeof MEASURES)[number]

const PICK: Record<Measure, (c: HourCell) => number | undefined> = {
  conversations: (c) => c.opened || undefined,
  first: (c) => c.first_reply_median_seconds,
}

const COLORS = ["bg-muted", "bg-chart-1/20", "bg-chart-1/40", "bg-chart-1/60", "bg-chart-1/80", "bg-chart-1"]
const HEADS = [0, 3, 6, 9, 12, 15, 18, 21]

const slotAt = (weekday: number, hour: number) => new Date(Date.UTC(2024, 0, weekday, hour))

function HourTable({
  label,
  rows,
  textOf,
  onPick,
}: {
  label: string
  rows: ReturnType<typeof hourGrid>["rows"]
  textOf: (cell: HourCell) => string
  onPick: (cell: HourCell) => void
}) {
  const { i18n } = useLingui()
  const [at, setAt] = useState({ row: 0, hour: 0 })
  const day = new Intl.DateTimeFormat(i18n.locale, { weekday: "short", timeZone: "UTC" })
  const time = new Intl.DateTimeFormat(i18n.locale, { hour: "numeric", timeZone: "UTC" })
  const move = (e: React.KeyboardEvent<HTMLTableElement>) => {
    const next = stepIn(at, e.key, getComputedStyle(e.currentTarget).direction === "rtl")
    if (!next) return
    e.preventDefault()
    e.currentTarget.querySelector<HTMLElement>(`[data-cell="${next.row}-${next.hour}"]`)?.focus()
  }
  return (
    <TooltipProvider>
      <div className="overflow-x-auto">
        <table
          role="grid"
          aria-label={label}
          className="w-full min-w-[46rem] table-fixed pointer-coarse:min-w-[67rem] text-xs"
          onKeyDown={move}
        >
          <thead>
            <tr>
              <td className="sticky start-0 z-10 w-14 bg-background" />
              {HEADS.map((h) => (
                <th
                  key={h}
                  scope="colgroup"
                  colSpan={3}
                  className="px-0.5 pb-1 text-start font-normal whitespace-nowrap text-muted-foreground"
                >
                  {time.format(slotAt(1, h))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, row) => (
              <tr key={r.weekday}>
                <th
                  scope="row"
                  className="sticky start-0 z-10 truncate bg-background pe-2 text-start font-normal text-muted-foreground"
                >
                  {day.format(slotAt(r.weekday, 0))}
                </th>
                {r.cells.map((c) => {
                  const text = textOf(c)
                  const pick = () => {
                    setAt({ row, hour: c.hour })
                    onPick(c)
                  }
                  return (
                    <td key={c.hour} className="p-px">
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <button
                              type="button"
                              aria-label={text}
                              data-cell={`${row}-${c.hour}`}
                              data-level={c.level}
                              tabIndex={at.row === row && at.hour === c.hour ? 0 : -1}
                              onFocus={pick}
                              onClick={pick}
                              className={cn(
                                "block h-7 w-full scroll-ms-14 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-inset",
                                COLORS[c.level]
                              )}
                            />
                          }
                        />
                        <TooltipContent>{text}</TooltipContent>
                      </Tooltip>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </TooltipProvider>
  )
}

export function HoursCard({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const { get, set, query, valid } = period
  const { week_start } = useReportZone()
  const report = useReportHours(query, valid)
  const [picked, setPicked] = useState<{ weekday: number; hour: number }>()
  const measure = MEASURES.find((m) => m === get("hours")) ?? "conversations"
  const names: Record<Measure, string> = { conversations: t`Conversations`, first: t`First reply` }
  const title = t`When conversations arrive`
  const { data } = report
  const { rows, max, measured } = hourGrid(data?.cells ?? [], week_start, PICK[measure])
  const slot = new Intl.DateTimeFormat(i18n.locale, {
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  })
  const counted = (conversations: number) =>
    t`${plural(conversations, { one: "# conversation", other: "# conversations" })}`
  const textOf = (c: HourCell) => {
    const median = c.first_reply_median_seconds
    const value =
      measure === "conversations"
        ? counted(c.opened)
        : median === undefined
          ? t`None`
          : `${formatSpan(median, i18n.locale)} · ${counted(c.first_replies)}`
    return `${slot.format(slotAt(c.weekday, c.hour))} · ${value}`
  }
  const shown = data?.cells.find((c) => c.weekday === picked?.weekday && c.hour === picked.hour)
  return (
    <Card
      label={title}
      title={title}
      actions={
        <>
          <Choices
            size="sm"
            label={t`Chart`}
            value={measure}
            options={MEASURES.map((m) => [m, names[m]] as const)}
            onChange={(m) => set({ hours: m === "conversations" ? "" : m })}
          />
          <Download
            query={query}
            download={downloadReportHours}
            disabled={!data?.cells.some((c) => c.opened || c.first_replies)}
          />
        </>
      }
      footer={
        measured && (
          <>
            <span className="flex items-center gap-1.5 tabular-nums">
              <Trans>None</Trans>
              <span aria-hidden className="flex gap-0.5">
                {COLORS.map((color) => (
                  <span key={color} className={cn("size-3 rounded-[3px]", color)} />
                ))}
              </span>
              {measure === "first" ? formatSpan(max, i18n.locale) : new Intl.NumberFormat(i18n.locale).format(max)}
            </span>
            {shown && (
              <span aria-hidden className="ms-auto text-foreground tabular-nums">
                {textOf(shown)}
              </span>
            )}
          </>
        )
      }
    >
      {report.error && !data ? (
        <ListError error={report.error} onRetry={() => void report.refetch()} />
      ) : (
        <CardBody>
          {!data ? (
            <Skeleton className="h-60 w-full" />
          ) : measured ? (
            <HourTable label={`${title}: ${names[measure]}`} rows={rows} textOf={textOf} onPick={setPicked} />
          ) : (
            <p className="py-16 text-center text-sm text-muted-foreground">
              {data.opened === 0 ? (
                <Trans>No conversations in this period</Trans>
              ) : (
                <Trans>Nothing was measured in this period.</Trans>
              )}
            </p>
          )}
        </CardBody>
      )}
    </Card>
  )
}
