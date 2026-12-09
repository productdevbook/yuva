import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ChartBlock } from "@/components/ChartBlock"
import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { Skeleton } from "@/components/ui/skeleton"
import { Box } from "@/features/broadcasts/Box"
import { useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { useLanguageReport } from "@/features/broadcasts/languageReport"
import { Points, sentOnes } from "@/features/broadcasts/LastSent"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import { ByList, GoalReached } from "@/features/broadcasts/ReportGoal"
import { ByLanguage, CampaignVisits, Links, Replies } from "@/features/broadcasts/ReportParts"
import type { Broadcast, BroadcastReport } from "@/lib/api"
import { useLanguageName } from "@/lib/format"
import { cn } from "@/lib/utils"

type Metric = "sent" | "replied" | "clicked" | "unsubscribed" | "bounced" | "complained"

const ALL = "all"
const HOURLY_MS = 72 * 3_600_000

function useTimes(b: Broadcast) {
  const { i18n } = useLingui()
  const start = b.started_at ? Date.parse(b.started_at) : 0
  const hour = new Intl.DateTimeFormat(i18n.locale, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })
  const day = new Intl.DateTimeFormat(i18n.locale, { day: "numeric", month: "short", timeZone: "UTC" })
  return (at: string) => {
    const hourly = start > 0 && Date.parse(at) < start + HOURLY_MS
    return (hourly ? hour : day).format(new Date(at))
  }
}

function usePrevious(b: Broadcast) {
  const items = useBroadcasts(b.inbox_id, ["sent"], "once").data?.pages.flatMap((p) => p.items) ?? []
  if (b.kind !== "once") return undefined
  const sent = sentOnes(items)
  const at = b.finished_at ?? b.updated_at
  return sent.find((x) => x.id !== b.id && (x.finished_at ?? x.updated_at) < at)
}

function Rest({ report }: { report: BroadcastReport }) {
  const { t } = useLingui()
  const num = useNumber()
  const c = report.counts
  const skipped = Object.values(c.skipped).reduce((n, v) => n + (v ?? 0), 0)
  const failed = num(c.failed)
  const left = num(skipped)
  const parts = [
    c.failed > 0 && t`${failed} refused by the mail server`,
    skipped > 0 && t`${left} skipped`,
    c.auto_replied > 0 &&
      plural(c.auto_replied, {
        one: "# automatic reply, only counted",
        other: "# automatic replies, only counted",
      }),
  ].filter(Boolean)
  if (parts.length === 0) return null
  return (
    <p className="flex flex-wrap gap-x-6 gap-y-1 border-t px-4 py-2.5 text-sm text-muted-foreground">
      {parts.map((p) => (
        <span key={String(p)}>{p}</span>
      ))}
    </p>
  )
}

function Results({
  b,
  report,
  previous,
  loading,
  picked,
  onPick,
}: {
  b: Broadcast
  report: BroadcastReport | undefined
  previous: Broadcast | undefined
  loading: boolean
  picked: Metric
  onPick: (m: Metric) => void
}) {
  const { t } = useLingui()
  const num = useNumber()
  const percent = usePercent()
  const c = report?.counts
  const rate = (m: Metric, counts = c) => (counts?.sent ? (counts[m] ?? 0) / counts.sent : 0)
  const people = (n: number) => plural(n, { one: "# person", other: "# people" })
  const mails = (n: number) => plural(n, { one: "# mail", other: "# mails" })
  const figures: { key: Metric; label: string; unit: (n: number) => string; goodDown?: boolean }[] = [
    { key: "sent", label: t({ message: "Sent", context: "broadcast state" }), unit: people },
    ...(b.click_tracking ? [{ key: "clicked" as Metric, label: t`Clicked`, unit: people }] : []),
    { key: "replied", label: t`Replied`, unit: people },
    { key: "unsubscribed", label: t`Unsubscribed`, unit: people, goodDown: true },
    { key: "bounced", label: t`Bounced`, unit: mails, goodDown: true },
    { key: "complained", label: t`Reported as spam`, unit: people, goodDown: true },
  ]
  const prior = previous?.name
  const total = num(c?.sent ?? 0)
  return (
    <Box
      title={<Trans>Results</Trans>}
      note={prior && <Trans>compared with {prior}</Trans>}
      foot={
        <p>
          <Trans>
            Rates are of the {total} e-mails sent; arrows show the change from the broadcast before. Yuva counts clicks
            and replies; it does not track opens.
          </Trans>
        </p>
      }
    >
      <ul className="grid grid-cols-2 divide-x divide-y sm:grid-cols-3 xl:grid-cols-6 xl:divide-y-0">
        {figures.map((f) => {
          const count = c?.[f.key] ?? 0
          const diff = previous && f.key !== "sent" ? rate(f.key) - rate(f.key, previous.counts) : 0
          const more = previous && f.key === "sent" ? count - previous.counts.sent : 0
          return (
            <li key={f.key}>
              <button
                type="button"
                aria-pressed={picked === f.key}
                onClick={() => onPick(f.key)}
                className={cn(
                  "flex h-full w-full flex-col gap-1 p-4 text-start text-sm outline-none hover:bg-muted/50 focus-visible:bg-muted",
                  picked === f.key && "shadow-[inset_0_-2px_0_var(--chart-1)]"
                )}
              >
                <span className="text-muted-foreground">{f.label}</span>
                {loading ? (
                  <Skeleton className="h-7 w-16" />
                ) : (
                  <span className="text-xl font-medium tabular-nums">
                    {f.key === "sent" ? num(count) : percent(rate(f.key))}
                  </span>
                )}
                <span className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
                  {f.key === "sent" ? (
                    more !== 0 && (
                      <span className={more > 0 ? "text-good" : "text-late"}>
                        {more > 0 ? "+" : "−"}
                        {num(Math.abs(more))}
                      </span>
                    )
                  ) : (
                    <>
                      <Points value={diff} goodDown={f.goodDown} />
                      <span>· {f.unit(count)}</span>
                    </>
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {report && <Rest report={report} />}
    </Box>
  )
}

export function Report({ b }: { b: Broadcast }) {
  const { t } = useLingui()
  const num = useNumber()
  const language = useLanguageName()
  const times = useTimes(b)
  const previous = usePrevious(b)
  const { whole, report, tags, locale, setLocale } = useLanguageReport(b)
  const [picked, setPicked] = useState<Metric>("sent")
  const names: Record<Metric, string> = {
    sent: t({ message: "Sent", context: "broadcast state" }),
    replied: t`Replied`,
    clicked: t`Clicked`,
    unsubscribed: t`Unsubscribed`,
    bounced: t`Bounced`,
    complained: t`Reported as spam`,
  }
  const name = names[picked]
  if (report.error && !report.data) return <ErrorAlert error={report.error} onRetry={() => void report.refetch()} />
  const data = report.data
  const sent = num(data?.counts.sent ?? 0)
  const clicked = num(data?.counts.clicked ?? 0)
  const replied = num(data?.counts.replied ?? 0)
  return (
    <>
      {data && data.counts.sent > 0 && (
        <p className="text-base">
          {b.click_tracking ? (
            <Trans>
              It went to <strong>{sent}</strong> people; <strong>{clicked}</strong> opened a link and{" "}
              <strong>{replied}</strong> replied, each reply a conversation in the inbox.
            </Trans>
          ) : (
            <Trans>
              It went to <strong>{sent}</strong> people and <strong>{replied}</strong> replied, each reply a
              conversation in the inbox.
            </Trans>
          )}
        </p>
      )}
      {tags.length > 0 && (
        <div className="w-52">
          <PickSelect
            label={t`Language`}
            value={locale || ALL}
            options={[[ALL, t`All languages`], ...tags.map((tag): [string, string] => [tag, language(tag)])]}
            onChange={(v) => setLocale(v === ALL ? "" : v)}
          />
        </div>
      )}
      <Results
        b={b}
        report={data}
        previous={locale ? undefined : previous}
        loading={report.isPending}
        picked={picked}
        onPick={setPicked}
      />
      <Box title={<Trans>Over time</Trans>}>
        <div className="p-4">
          <ChartBlock
            title={name}
            loading={report.isPending}
            empty={<Trans>Nothing has happened yet.</Trans>}
            rows={(data?.timeline ?? []).map((p) => ({ at: p.at, n: p[picked] }))}
            series={[{ key: "n", label: name, color: "var(--chart-1)" }]}
            name={times}
            format={num}
            bars
          />
        </div>
      </Box>
      {data && (
        <>
          {b.click_tracking && <Links b={b} report={data} />}
          {!locale && whole.data && <ByLanguage b={b} report={whole.data} />}
          {!locale && <ByList report={data} />}
          <Replies report={data} />
          <CampaignVisits b={b} report={data} />
          {!locale && <GoalReached b={b} report={data} />}
        </>
      )}
    </>
  )
}
