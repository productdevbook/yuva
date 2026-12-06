import { Trans, useLingui } from "@lingui/react/macro"
import { Bar, BarChart, Cell, CartesianGrid, XAxis, YAxis } from "recharts"

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import type { Home } from "@/features/overview/data"

export function ActivityChart({ days }: { days: Home["activity"]["days"] }) {
  const { t, i18n } = useLingui()
  const format = new Intl.DateTimeFormat(i18n.locale, { day: "numeric", month: "short", timeZone: "UTC" })
  const dayName = (day: unknown) => format.format(new Date(String(day)))
  const today = days.at(-1)?.day
  const cells = (key: string) =>
    days.map((d) => (
      <Cell
        key={d.day}
        fillOpacity={d.day === today ? 0.4 : 1}
        stroke={`var(--color-${key})`}
        strokeDasharray={d.day === today ? "3 3" : undefined}
      />
    ))
  const config = {
    conversations: { label: t`Came in`, color: "var(--chart-3)" },
    closed: { label: t`Finished`, color: "var(--chart-1)" },
  }
  return (
    <>
      <ChartContainer config={config} className="aspect-auto h-60 w-full">
        <BarChart data={days} barGap={2} margin={{ left: 0, right: 12 }}>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="day"
            tickFormatter={dayName}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            minTickGap={24}
          />
          <YAxis width="auto" allowDecimals={false} tickLine={false} axisLine={false} />
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(day) => (day === today ? t`${dayName(day)}, so far` : dayName(day))}
              />
            }
          />
          <ChartLegend itemSorter={null} content={<ChartLegendContent />} />
          <Bar
            dataKey="conversations"
            fill="var(--color-conversations)"
            radius={[4, 4, 0, 0]}
            maxBarSize={12}
            isAnimationActive={false}
          >
            {cells("conversations")}
          </Bar>
          <Bar
            dataKey="closed"
            fill="var(--color-closed)"
            radius={[4, 4, 0, 0]}
            maxBarSize={12}
            isAnimationActive={false}
          >
            {cells("closed")}
          </Bar>
        </BarChart>
      </ChartContainer>
      <p className="text-xs text-muted-foreground">
        <Trans>The dashed part is not complete yet.</Trans>
      </p>
      <table className="sr-only">
        <thead>
          <tr>
            <th>{t`Day`}</th>
            <th>{config.conversations.label}</th>
            <th>{config.closed.label}</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <th>{dayName(d.day)}</th>
              <td>{d.conversations}</td>
              <td>{d.closed}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
