import { useLingui } from "@lingui/react/macro"
import { Area, Bar, Cell, CartesianGrid, ComposedChart, ReferenceArea, ReferenceLine, XAxis, YAxis } from "recharts"

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import type { ChartProps } from "@/components/ChartBlock"
import { cn } from "@/lib/utils"

const SO_FAR = "__so_far"

function withSoFar(rows: ChartProps["rows"], series: ChartProps["series"], partial?: string) {
  const at = rows.findIndex((r) => r.at === partial)
  if (at < 0) return rows
  return rows.map((r, i) => {
    if (i < at - 1 || i > at) return r
    const copy = { ...r }
    for (const s of series) {
      copy[`${s.key}${SO_FAR}`] = r[s.key]
      if (i === at) delete copy[s.key]
    }
    return copy
  })
}

export function SeriesChart({
  rows,
  series,
  name,
  format,
  bars,
  decimals,
  marks,
  partial,
  target,
  className,
}: ChartProps) {
  const { t } = useLingui()
  const config = Object.fromEntries(series.map((s) => [s.key, { label: s.label, color: s.color }]))
  const data = bars ? rows : withSoFar(rows, series, partial)
  const open = rows.findIndex((r) => r.at === partial)
  return (
    <ChartContainer config={config} className={cn("aspect-auto h-64 w-full", className)}>
      <ComposedChart data={data} barGap={2} margin={{ left: 0, right: 12, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="at"
          tickFormatter={(at) => name(String(at))}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={28}
        />
        <YAxis
          width="auto"
          allowDecimals={!!decimals}
          tickLine={false}
          axisLine={false}
          tickFormatter={(v) => format(Number(v))}
        />
        <ChartTooltip
          content={(props) => (
            <ChartTooltipContent
              active={props.active}
              label={props.label}
              payload={props.payload?.flatMap((item) => {
                const key = String(item.dataKey ?? "")
                if (!key.endsWith(SO_FAR)) return [item]
                const base = key.slice(0, -SO_FAR.length)
                return props.payload?.some((x) => x.dataKey === base) ? [] : [{ ...item, dataKey: base, name: base }]
              })}
              labelFormatter={(_, items) => {
                const at = String(items?.[0]?.payload.at ?? "")
                return at === partial ? t`${name(at)}, so far` : name(at)
              }}
              formatter={(value, key) => (
                <span className="flex w-full items-center gap-2">
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-xs"
                    style={{ background: `var(--color-${String(key)})` }}
                  />
                  <span className="flex-1 text-muted-foreground">{config[String(key)]?.label}</span>
                  <span className="font-medium tabular-nums">{format(Number(value))}</span>
                </span>
              )}
            />
          )}
        />
        {series.length > 1 && <ChartLegend itemSorter={null} content={<ChartLegendContent />} />}
        {marks?.map((m) => {
          const color = m.late ? "var(--warn)" : "var(--muted-foreground)"
          return m.from === m.to ? (
            <ReferenceLine key={m.id} x={m.from} stroke={color} strokeDasharray="3 3" ifOverflow="extendDomain" />
          ) : (
            <ReferenceArea key={m.id} x1={m.from} x2={m.to} fill={color} fillOpacity={0.08} ifOverflow="extendDomain" />
          )
        })}
        {target && (
          <ReferenceLine
            y={target.value}
            stroke="var(--muted-foreground)"
            strokeDasharray="2 3"
            ifOverflow="extendDomain"
            label={{ value: target.label, position: "insideTopRight", fontSize: 11, fill: "var(--muted-foreground)" }}
          />
        )}
        {series.map((s, i) =>
          bars ? (
            <Bar
              key={s.key}
              dataKey={s.key}
              fill={`var(--color-${s.key})`}
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
              isAnimationActive={false}
            >
              {open >= 0 &&
                rows.map((r, i) => (
                  <Cell
                    key={r.at}
                    fillOpacity={i === open ? 0.4 : 1}
                    stroke={`var(--color-${s.key})`}
                    strokeDasharray={i === open ? "3 3" : undefined}
                  />
                ))}
            </Bar>
          ) : (
            <Area
              key={s.key}
              dataKey={s.key}
              type="linear"
              stroke={`var(--color-${s.key})`}
              strokeWidth={2}
              strokeDasharray={s.dashed ? "4 4" : undefined}
              fill={`var(--color-${s.key})`}
              fillOpacity={i === 0 ? 0.1 : 0}
              connectNulls
              isAnimationActive={false}
            />
          )
        )}
        {!bars &&
          open >= 0 &&
          series.map((s, i) => (
            <Area
              key={`${s.key}${SO_FAR}`}
              dataKey={`${s.key}${SO_FAR}`}
              legendType="none"
              type="linear"
              stroke={`var(--color-${s.key})`}
              strokeWidth={2}
              strokeOpacity={0.55}
              strokeDasharray="3 3"
              fill={`var(--color-${s.key})`}
              fillOpacity={i === 0 ? 0.05 : 0}
              dot={open === 0}
              connectNulls
              isAnimationActive={false}
            />
          ))}
      </ComposedChart>
    </ChartContainer>
  )
}
