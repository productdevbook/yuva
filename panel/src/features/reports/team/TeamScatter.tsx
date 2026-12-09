import { useLingui } from "@lingui/react/macro"
import { ChartLineIcon, TableIcon } from "lucide-react"
import { useState } from "react"
import { CartesianGrid, LabelList, ReferenceLine, Scatter, ScatterChart, XAxis, YAxis } from "recharts"

import { DataTable } from "@/components/DataTable"
import { IconButton } from "@/components/IconButton"
import { ChartContainer, ChartTooltip } from "@/components/ui/chart"
import { Card, CardBody, Flush } from "@/features/reports/Card"
import type { FigureRow } from "@/features/reports/team/columns"
import { formatSpan } from "@/lib/format"

type Point = { key: string; name: string; replies: number; first: number }

export function TeamScatter({ rows, goal }: { rows: FigureRow[]; goal?: number }) {
  const { t, i18n } = useLingui()
  const [table, setTable] = useState(false)
  const number = new Intl.NumberFormat(i18n.locale)
  const span = (s: number) => formatSpan(s, i18n.locale)
  const points: Point[] = rows.flatMap((r) =>
    r.v.first_reply_median_seconds === undefined
      ? []
      : [{ key: r.key, name: r.name, replies: r.v.replies ?? 0, first: r.v.first_reply_median_seconds }]
  )
  if (points.length < 2) return null
  const goalText = goal === undefined ? "" : span(goal)
  const title = t`Load and first reply`
  return (
    <Card
      title={title}
      text={t`Each dot is a member: further right means more replies, higher means a later first reply.`}
      actions={
        <IconButton label={table ? t`Show as a chart` : t`Show as a table`} onClick={() => setTable(!table)}>
          {table ? <ChartLineIcon /> : <TableIcon />}
        </IconButton>
      }
    >
      {table ? (
        <Flush>
          <DataTable
            label={title}
            rows={points}
            rowKey={(p) => p.key}
            columns={[
              { key: "name", head: t`Member`, text: true, cell: (p) => p.name },
              { key: "replies", head: t`Replies`, cell: (p) => number.format(p.replies) },
              { key: "first", head: t`First reply, median`, cell: (p) => span(p.first) },
            ]}
          />
        </Flush>
      ) : (
        <CardBody>
          <ChartContainer
            config={{ first: { label: t`First reply, median`, color: "var(--chart-1)" } }}
            className="aspect-auto h-72 w-full"
          >
            <ScatterChart margin={{ top: 12, right: 24, bottom: 4, left: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis
                type="number"
                dataKey="replies"
                name={t`Replies`}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => number.format(Number(v))}
              />
              <YAxis
                type="number"
                dataKey="first"
                name={t`First reply, median`}
                width="auto"
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => span(Number(v))}
              />
              <ChartTooltip
                cursor={false}
                content={({ active, payload }) => {
                  const p = payload?.[0]?.payload as Point | undefined
                  if (!active || !p) return null
                  return (
                    <div className="grid gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
                      <span className="font-medium">{p.name}</span>
                      <span className="flex justify-between gap-4">
                        <span className="text-muted-foreground">{t`Replies`}</span>
                        <span className="tabular-nums">{number.format(p.replies)}</span>
                      </span>
                      <span className="flex justify-between gap-4">
                        <span className="text-muted-foreground">{t`First reply, median`}</span>
                        <span className="tabular-nums">{span(p.first)}</span>
                      </span>
                    </div>
                  )
                }}
              />
              {goal !== undefined && (
                <ReferenceLine
                  y={goal}
                  stroke="var(--muted-foreground)"
                  strokeDasharray="2 3"
                  ifOverflow="extendDomain"
                  label={{
                    value: t`Target ${goalText}`,
                    position: "insideTopLeft",
                    fontSize: 11,
                    fill: "var(--muted-foreground)",
                  }}
                />
              )}
              <Scatter data={points} fill="var(--color-first)" isAnimationActive={false}>
                <LabelList dataKey="name" position="right" className="fill-foreground text-xs" />
              </Scatter>
            </ScatterChart>
          </ChartContainer>
        </CardBody>
      )}
    </Card>
  )
}
