import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { ChartBlock } from "@/components/ChartBlock"
import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Box } from "@/features/broadcasts/Box"
import { Points } from "@/features/broadcasts/LastSent"
import { broadcastLink } from "@/features/broadcasts/link"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import { useScoped } from "@/features/broadcasts/useScoped"
import { api, unwrap, type TriggeredReport } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatShort } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useProductInbox } from "@/lib/products"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

type Days = 30 | 90
type Metric = "sent" | "replied" | "clicked" | "unsubscribed" | "bounced" | "complained"

function useTriggeredReport(days: Days, inbox: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.triggeredReport(ws, inbox, days),
    queryFn: () =>
      unwrap(api.GET("/v1/broadcasts/triggered-report", { params: { query: { days, inbox_id: inbox || undefined } } })),
    staleTime: 60_000,
  })
}

function Markers({ report }: { report: TriggeredReport }) {
  const { i18n } = useLingui()
  const at = useScoped()
  const text = useEnumText()
  if (report.markers.length === 0) return null
  const kinds = {
    scheduled: <Trans>started</Trans>,
    paused: <Trans>paused</Trans>,
    resumed: <Trans>resumed</Trans>,
    cancelled: <Trans>stopped</Trans>,
  }
  return (
    <details className="border-t px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium">
        <Trans>Starts, pauses and stops</Trans>
      </summary>
      <ul className="mt-2 flex flex-col gap-1.5">
        {[...report.markers].reverse().map((m) => (
          <li key={`${m.at}|${m.broadcast.id}|${m.kind}`} className="flex flex-wrap gap-x-2">
            <time dateTime={m.at} className="text-muted-foreground tabular-nums">
              {formatShort(m.at, i18n.locale)}
            </time>
            <Link to={at(broadcastLink(m.broadcast.id))} className="underline-offset-4 hover:underline" dir="auto">
              {m.broadcast.name}
            </Link>
            <span>{kinds[m.kind]}</span>
            {m.reason && <span className="text-muted-foreground">{text.pauseReason[m.reason]}</span>}
          </li>
        ))}
      </ul>
      {report.markers_truncated && (
        <p className="mt-2 text-xs text-muted-foreground">
          <Trans>Only the newest 500 are listed.</Trans>
        </p>
      )}
    </details>
  )
}

export function TriggeredReportBox() {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const percent = usePercent()
  const inbox = useProductInbox()
  const [days, setDays] = useState<Days>(30)
  const [picked, setPicked] = useState<Metric>("sent")
  const query = useTriggeredReport(days, inbox)
  const r = query.data
  const names: Record<Metric, string> = {
    sent: t({ message: "Sent", context: "broadcast state" }),
    replied: t`Replied`,
    clicked: t`Clicked`,
    unsubscribed: t`Unsubscribed`,
    bounced: t`Bounced`,
    complained: t`Reported as spam`,
  }
  const day = new Intl.DateTimeFormat(i18n.locale, { day: "numeric", month: "short", timeZone: "UTC" })
  const metrics: Metric[] = [
    "sent",
    ...(r && r.click_tracking_emails > 0 ? (["clicked"] as Metric[]) : []),
    "replied",
    "unsubscribed",
    "bounced",
    "complained",
  ]
  if (query.error && !r) return <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />
  if (r && r.current.sent === 0 && r.previous.sent === 0 && r.markers.length === 0) return null
  return (
    <Box
      title={<Trans>Last {days} days</Trans>}
      actions={
        <Choices
          size="sm"
          label={t`Period`}
          value={String(days)}
          options={[
            ["30", t`30 days`],
            ["90", t`90 days`],
          ]}
          onChange={(v) => setDays(v === "90" ? 90 : 30)}
        />
      }
      foot={
        <Trans>
          All triggered e-mails together, compared with the {days} days before. Yuva counts clicks and replies; it does
          not track opens.
        </Trans>
      }
    >
      <ul className="grid grid-cols-2 divide-x divide-y sm:grid-cols-3 xl:grid-cols-6 xl:divide-y-0">
        {metrics.map((m) => {
          const cur = r?.current
          const prev = r?.previous
          const count = cur?.[m] ?? 0
          const rate = (w: typeof cur) =>
            !w ? 0 : m === "clicked" ? (w.click_base ? w.clicked / w.click_base : 0) : w.sent ? w[m] / w.sent : 0
          const diff = m === "sent" ? 0 : rate(cur) - rate(prev)
          const more = m === "sent" ? count - (prev?.sent ?? 0) : 0
          return (
            <li key={m}>
              <button
                type="button"
                aria-pressed={picked === m}
                onClick={() => setPicked(m)}
                className={cn(
                  "flex h-full w-full flex-col gap-1 p-4 text-start text-sm outline-none hover:bg-muted/50 focus-visible:bg-muted",
                  picked === m && "shadow-[inset_0_-2px_0_var(--chart-1)]"
                )}
              >
                <span className="text-muted-foreground">{names[m]}</span>
                <span className="text-xl font-medium tabular-nums">
                  {m === "sent" ? num(count) : percent(rate(cur))}
                </span>
                <span className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
                  {m === "sent" ? (
                    more !== 0 && (
                      <span className={more > 0 ? "text-good" : "text-late"}>
                        {more > 0 ? "+" : "−"}
                        {num(Math.abs(more))}
                      </span>
                    )
                  ) : (
                    <>
                      <Points value={diff} goodDown={m !== "clicked" && m !== "replied"} />
                      <span>· {num(count)}</span>
                    </>
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <div className="border-t p-4">
        <ChartBlock
          title={names[picked]}
          loading={query.isPending}
          empty={<Trans>Nothing was sent in this period.</Trans>}
          rows={(r?.series ?? []).map((p) => ({ at: p.day, n: p[picked] }))}
          series={[{ key: "n", label: names[picked], color: "var(--chart-1)" }]}
          name={(at) => day.format(new Date(at))}
          format={num}
          bars
          marks={(r?.markers ?? [])
            .filter((m) => m.kind === "paused")
            .map((m) => ({
              id: `${m.at}|${m.broadcast.id}`,
              from: m.at.slice(0, 10),
              to: m.at.slice(0, 10),
              late: true,
            }))}
        />
      </div>
      {r && <Markers report={r} />}
    </Box>
  )
}
