import { Trans, useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react"
import { useEffect, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SettingsPart } from "@/components/SettingsPart"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { useHealthWatch } from "@/features/analytics/queries"
import { dropped, readBaseline, since, writeBaseline, type Baseline } from "@/features/analytics/settings/healthCounts"
import type { AnalyticsProperty } from "@/lib/api"
import { formatDateTime } from "@/lib/format"

export function TestEvents({ p }: { p: AnalyticsProperty }) {
  const { t, i18n } = useLingui()
  const watch = useHealthWatch(p.id)
  const h = watch.data
  const [base, setBase] = useState<Baseline | null>(null)
  if (h && !base) setBase(readBaseline(p.id, watch.dataUpdatedAt) ?? { at: watch.dataUpdatedAt, days: h.days })
  useEffect(() => {
    if (base) writeBaseline(p.id, base)
  }, [p.id, base])
  if (!h || !base) return watch.error ? <ErrorAlert error={watch.error} /> : <Skeleton className="h-64 w-full" />
  const fmt = new Intl.NumberFormat(i18n.locale)
  const c = since(h.days, base.days)
  const { late, invalid, origin, bot, rate, excluded, over_limit, buffer } = c.dropped
  const at = new Intl.DateTimeFormat(i18n.locale, { timeStyle: "short" }).format(new Date(base.at))
  const last = h.last_event_at ? formatDateTime(h.last_event_at, i18n.locale) : ""
  const rows: [value: number, label: string, help: string][] = [
    [c.accepted, t`Counted`, t`Taken and stored. They show up in Realtime within a minute.`],
    [late, t`Too late`, t`Older than 72 hours. Apps keep events without a connection for at most that long.`],
    [
      invalid,
      t`Invalid`,
      t`Broken events, such as a screen address that does not start with app://, a reserved name or too many props.`,
    ],
    [
      origin,
      t`Refused`,
      t`From a site that is not one of the domains, or from an app whose platform is not turned on.`,
    ],
    [
      bot + rate + excluded + over_limit + buffer,
      t`Other drops`,
      t`Bots, rate limits, excluded addresses and paths, the monthly limit or a busy server.`,
    ],
  ]
  return (
    <SettingsPart
      title={<Trans>Test events</Trans>}
      text={
        <Trans>
          Send a screen or an event from your app or backend while this page is open, and see whether it reached the
          server. Refreshes every 5 seconds.
        </Trans>
      }
    >
      <Alert>
        {dropped(c.dropped) > 0 ? (
          <TriangleAlertIcon className="text-warn" />
        ) : c.accepted > 0 ? (
          <CircleCheckIcon className="text-good" />
        ) : (
          <Spinner />
        )}
        <AlertTitle>
          {dropped(c.dropped) > 0 ? (
            <Trans>Some events were dropped. The reasons are below.</Trans>
          ) : c.accepted > 0 ? (
            <Trans>Events are arriving.</Trans>
          ) : (
            <Trans>Waiting for events since {at}.</Trans>
          )}
        </AlertTitle>
      </Alert>
      <dl className="flex flex-col text-sm">
        {rows.map(([value, label, help]) => (
          <div key={label} className="flex items-baseline gap-4 border-b py-2.5 last:border-b-0">
            <dt className="flex min-w-0 flex-1 flex-col">
              {label}
              <span className="text-muted-foreground">{help}</span>
            </dt>
            <dd className="font-medium tabular-nums">{fmt.format(value)}</dd>
          </div>
        ))}
      </dl>
      <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
        {last ? <Trans>Last event: {last}</Trans> : <Trans>No event yet.</Trans>}
        <Button variant="ghost" size="sm" onClick={() => setBase({ at: watch.dataUpdatedAt, days: h.days })}>
          <Trans>Start over</Trans>
        </Button>
      </div>
    </SettingsPart>
  )
}
