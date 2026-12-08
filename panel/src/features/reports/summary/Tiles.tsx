import { Trans, useLingui } from "@lingui/react/macro"

import { Skeleton } from "@/components/ui/skeleton"
import { Delta } from "@/features/reports/Delta"
import { ratingShare, slaCounts, slaShare } from "@/features/reports/figures"
import { Sentence, Value } from "@/features/reports/Sentence"
import type { Summary } from "@/features/reports/summary/data"
import { formatSpan } from "@/lib/format"

type Tile = {
  key: string
  label: string
  value: string
  now?: number
  before?: number
  points?: boolean
  goodDown?: boolean
  note: React.ReactNode
}

export function Lead({ s }: { s: Summary }) {
  const { i18n } = useLingui()
  if (!s.now) return null
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const visitors = s.visitors && number.format(s.visitors.now)
  const change = s.visitors?.before ? s.visitors.now / s.visitors.before - 1 : undefined
  const part = change === undefined ? "" : percent.format(Math.abs(change))
  const opened = number.format(s.now.opened ?? 0)
  const first = s.now.first_reply_median_seconds
  const earlier = s.before?.first_reply_median_seconds
  const median = first === undefined ? "" : formatSpan(first, i18n.locale)
  const old = earlier === undefined ? "" : formatSpan(earlier, i18n.locale)
  return (
    <Sentence>
      {visitors &&
        (change === undefined || Math.round(change * 100) === 0 ? (
          <Trans>
            In this period <Value>{visitors}</Value> visitors came to your sites.
          </Trans>
        ) : change > 0 ? (
          <Trans>
            In this period <Value>{visitors}</Value> visitors came to your sites, {part} more than before.
          </Trans>
        ) : (
          <Trans>
            In this period <Value>{visitors}</Value> visitors came to your sites, {part} fewer than before.
          </Trans>
        ))}{" "}
      <Trans>
        Support opened <Value>{opened}</Value> conversations.
      </Trans>{" "}
      {median &&
        (old ? (
          <Trans>
            The median first reply was <Value>{median}</Value>; before it was {old}.
          </Trans>
        ) : (
          <Trans>
            The median first reply was <Value>{median}</Value>.
          </Trans>
        ))}
    </Sentence>
  )
}

export function Tiles({ s }: { s: Summary }) {
  const { t, i18n } = useLingui()
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const span = (x?: number) => (x === undefined ? "—" : formatSpan(x, i18n.locale))
  const { now, before } = s
  const only = s.properties.length === 1 ? s.properties[0]!.name : ""
  const sla = slaCounts(now)
  const slaBefore = slaCounts(before)
  const tiles: Tile[] = [
    ...(s.properties.length > 0
      ? [
          {
            key: "visitors",
            label: t`Visitors`,
            value: s.visitors ? number.format(s.visitors.now) : "—",
            now: s.visitors?.now,
            before: s.visitors?.before,
            note: [s.visitors?.before !== undefined && t`before ${number.format(s.visitors.before)}`, only]
              .filter(Boolean)
              .join(" · "),
          },
        ]
      : []),
    {
      key: "opened",
      label: t`Came in`,
      value: number.format(now?.opened ?? 0),
      now: now?.opened ?? 0,
      before: before?.opened,
      note: before && t`before ${number.format(before.opened ?? 0)}`,
    },
    {
      key: "first",
      label: t`First reply, median`,
      value: span(now?.first_reply_median_seconds),
      now: now?.first_reply_median_seconds,
      before: before?.first_reply_median_seconds,
      goodDown: true,
      note: before?.first_reply_median_seconds !== undefined && t`before ${span(before.first_reply_median_seconds)}`,
    },
    {
      key: "sla",
      label: t`SLA met`,
      value: slaShare(now) === undefined ? "—" : percent.format(slaShare(now)!),
      now: slaShare(now),
      before: slaShare(before),
      points: true,
      note:
        sla.met + sla.breached > 0 &&
        t`breached ${number.format(sla.breached)} times, before ${number.format(slaBefore.breached)}`,
    },
    {
      key: "rating",
      label: t`Satisfied`,
      value: ratingShare(now) === undefined ? "—" : percent.format(ratingShare(now)!),
      now: ratingShare(now),
      before: ratingShare(before),
      points: true,
      note:
        ratingShare(now) !== undefined &&
        t`${number.format(now?.ratings?.good ?? 0)} good, ${number.format(now?.ratings?.bad ?? 0)} bad`,
    },
  ]
  return (
    <section
      aria-label={t`Figures`}
      className="grid grid-cols-2 overflow-hidden rounded-[10px] border sm:grid-cols-3 xl:grid-cols-5 [&>*]:border-e [&>*]:border-b"
    >
      {tiles.map((x) => (
        <div key={x.key} className="-me-px -mb-px flex min-w-0 flex-col gap-0.5 p-3.5">
          <span className="truncate text-[13px] text-muted-foreground">{x.label}</span>
          {!now ? (
            <Skeleton className="h-7 w-16" />
          ) : (
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-2xl font-medium tabular-nums">{x.value}</span>
              <Delta now={x.now} before={x.before} points={x.points} goodDown={x.goodDown} />
            </span>
          )}
          <span className="truncate text-xs text-muted-foreground">{x.note || <Trans>no comparison</Trans>}</span>
        </div>
      ))}
    </section>
  )
}
