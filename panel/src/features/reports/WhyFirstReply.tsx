import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowRightIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { ProductMark } from "@/components/ProductMark"
import { Card } from "@/features/reports/Card"
import { useReport, type ReportQuery } from "@/features/reports/data"
import type { ReportPeriod } from "@/features/reports/period"
import type { ChannelKind } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatSpan } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import type { components } from "@/lib/schema.gen"
import { useInboxes } from "@/lib/workspace"

type ReportGroup = components["schemas"]["ReportGroup"]

const SHOWN = 3

type Pair = { inbox: string; channel?: ChannelKind; n: number; m?: number; n0: number; m0?: number; part: number }

const keyOf = (g: ReportGroup) => `${g.key ?? ""}|${g.key2 ?? ""}`

function pairsOf(now: ReportGroup[], before: ReportGroup[]) {
  const total = (gs: ReportGroup[]) => gs.reduce((n, g) => n + (g.totals.first_replies ?? 0), 0) || 1
  const all = total(now)
  const all0 = total(before)
  const old = new Map(before.map((g) => [keyOf(g), g.totals]))
  const pairs = now.flatMap((g): Pair[] => {
    if (!g.key) return []
    const v0 = old.get(keyOf(g))
    const n = g.totals.first_replies ?? 0
    const m = g.totals.first_reply_median_seconds
    const n0 = v0?.first_replies ?? 0
    const m0 = v0?.first_reply_median_seconds
    const part = (n / all) * (m ?? 0) - (n0 / all0) * (m0 ?? 0)
    return part > 0 ? [{ inbox: g.key, channel: g.key2 as ChannelKind | undefined, n, m, n0, m0, part }] : []
  })
  const sum = pairs.reduce((s, p) => s + p.part, 0)
  return pairs.map((p) => ({ ...p, part: p.part / sum })).toSorted((a, b) => b.part - a.part)
}

export function WhyFirstReply({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const inboxes = useInboxes().data ?? []
  const products = useProducts()
  const ask: Pick<ReportQuery, "group_by" | "metrics"> = { group_by: ["inbox", "channel"], metrics: ["first_reply"] }
  const now = useReport({ ...period.query, ...ask }, period.valid)
  const before = useReport({ ...period.previous, ...ask }, period.valid)
  const m = now.data?.totals.first_reply_median_seconds
  const m0 = before.data?.totals.first_reply_median_seconds
  if (m === undefined || m0 === undefined || m - m0 < 60) return null
  const pairs = pairsOf(now.data?.groups ?? [], before.data?.groups ?? [])
  if (pairs.length === 0) return null
  const shown = pairs.slice(0, SHOWN)
  const rest = pairs.slice(SHOWN)
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const span = (s?: number) => (s === undefined ? "—" : formatSpan(s, i18n.locale))
  const rise = formatSpan(m - m0, i18n.locale)
  const restN = number.format(rest.length)
  const row = (key: string, name: React.ReactNode, p: Omit<Pair, "inbox" | "channel">, to?: string) => {
    const count = number.format(p.n)
    const earlier = number.format(p.n0)
    return (
      <li
        key={key}
        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-t px-4 py-2.5 text-sm sm:px-[18px] md:grid-cols-[minmax(0,1.4fr)_8rem_10rem_minmax(0,1fr)_auto]"
      >
        <span className="flex min-w-0 items-center gap-2 font-medium">{name}</span>
        <span className="text-end tabular-nums md:text-start">
          {span(p.m0)} → {span(p.m)}
        </span>
        <span className="text-[13px] text-muted-foreground max-md:hidden">
          <Trans>
            {count} replied, before {earlier}
          </Trans>
        </span>
        <span className="flex items-center gap-2 max-md:col-span-2">
          <span aria-hidden className="h-1.5 flex-1 rounded-full bg-muted">
            <span className="block h-full rounded-full bg-chart-1" style={{ width: `${p.part * 100}%` }} />
          </span>
          <span className="w-10 text-end text-[13px] tabular-nums">{percent.format(p.part)}</span>
        </span>
        {to ? (
          <Link to={to} className="flex items-center gap-1 text-[13px] text-primary hover:underline max-md:hidden">
            <Trans>Conversations</Trans>
            <ArrowRightIcon className="size-3.5 rtl:rotate-180" />
          </Link>
        ) : (
          <span className="max-md:hidden" />
        )}
      </li>
    )
  }
  return (
    <Card
      title={<Trans>Why first reply grew</Trans>}
      note={<Trans>against the previous period</Trans>}
      text={
        <Trans>
          The product and channel pairs that carry most of the {rise} rise in the median. A row opens those
          conversations.
        </Trans>
      }
      label={t`Why first reply grew`}
    >
      <ul>
        {shown.map((p) => {
          const inbox = inboxes.find((i) => i.id === p.inbox)
          const product = productOf(products, p.inbox)
          const channel = p.channel ? text.channel[p.channel] : t`No channel`
          const name = `${inbox?.name ?? t`Deleted inbox`} · ${channel}`
          const query = new URLSearchParams({ view: "all", product: product?.id ?? p.inbox })
          if (p.channel) query.set("channel_kind", p.channel)
          return row(
            `${p.inbox}|${p.channel ?? ""}`,
            <>
              {inbox && <ProductMark inbox={product?.inbox ?? inbox} size="sm" />}
              <span className="truncate">{name}</span>
            </>,
            p,
            `/inbox?${query.toString()}`
          )
        })}
        {rest.length > 0 &&
          row(
            "rest",
            <span className="truncate text-muted-foreground">
              <Trans>{restN} other pairs</Trans>
            </span>,
            {
              n: rest.reduce((s, p) => s + p.n, 0),
              n0: rest.reduce((s, p) => s + p.n0, 0),
              part: rest.reduce((s, p) => s + p.part, 0),
            }
          )}
      </ul>
    </Card>
  )
}
