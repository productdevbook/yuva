import { Trans, useLingui } from "@lingui/react/macro"
import { CircleAlertIcon, CirclePauseIcon, ClockIcon } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { BroadcastProgress } from "@/features/broadcasts/BroadcastState"
import { useNumber } from "@/features/broadcasts/numbers"
import { paceGap } from "@/features/broadcasts/pace"
import { progressOf } from "@/features/broadcasts/state"
import { useNow } from "@/hooks/use-now"
import type { Broadcast } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatDateTime, formatDuration, formatRelative } from "@/lib/format"
import { addDays, clock, localParts, utcLine, windowInstants, zoneCity, zonedDateTime, zoneLabel } from "@/lib/zones"

function Line({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-sm text-muted-foreground">
      <ClockIcon className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  )
}

function Waits({ b, now }: { b: Broadcast; now: number }) {
  const { i18n } = useLingui()
  const city = zoneCity(b.timezone)
  const limit = b.waiting_until && clock(new Date(b.waiting_until), b.timezone, i18n.locale)
  const opens = b.window_opens_at && clock(new Date(b.window_opens_at), b.timezone, i18n.locale)
  const relative = b.window_opens_at ? formatRelative(b.window_opens_at, i18n.locale) : ""
  const next = b.pace_next_at && Date.parse(b.pace_next_at) > now ? b.pace_next_at : ""
  const local = next && formatDateTime(next, i18n.locale)
  const utc = next && utcLine(next, i18n.locale)
  return (
    <>
      {opens && (
        <Line>
          <Trans>
            Waiting for sending hours · opens at {opens} {city} time ({relative})
          </Trans>
        </Line>
      )}
      {limit && (
        <Line>
          <Trans>
            Daily limit reached · continues at {limit} {city} time
          </Trans>
        </Line>
      )}
      {next && (b.state === "sending" || b.state === "active") && (
        <Line>
          <Trans>
            Next mail on {local} ({utc} UTC), at this broadcast’s pace.
          </Trans>
        </Line>
      )}
    </>
  )
}

function Sending({ b, now }: { b: Broadcast; now: number }) {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const rate = useInboxChannels(b.inbox_id).data?.find((c) => c.id === b.channel_id)?.email?.broadcast_rate
  const { done, total } = progressOf(b)
  const left = Math.max(0, total - done)
  const sent = num(done)
  const all = num(total)
  const prepared = num(b.counts.prepared ?? 0)
  const gap = paceGap(b.pace)
  const per = rate ? Math.max(1 / rate, gap) : 0
  const next = b.pace_next_at ? Date.parse(b.pace_next_at) : 0
  const start = gap > 0 && next > now ? next : now
  const finish = start + (left - (start > now ? 1 : 0)) * per * 1000
  const today = localParts(b.timezone, new Date(now)).date
  const hours = b.send_window
  const open =
    hours &&
    [addDays(today, -1), today]
      .map((d) => windowInstants(b.timezone, d, hours.start, hours.end))
      .find((w) => w && w.from.getTime() <= now && now < w.to.getTime())
  const fits = !hours || (!!open && finish <= open.to.getTime())
  const end =
    b.state === "sending" && rate && left > 0 && !b.waiting_until && !b.window_opens_at && fits
      ? formatDateTime(new Date(finish).toISOString(), i18n.locale)
      : ""
  const every = gap > 0 ? formatDuration(gap, i18n.locale) : ""
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
        <span className="font-medium tabular-nums">
          {b.state === "preparing" ? (
            <Trans>Taking the recipients: {prepared} so far</Trans>
          ) : (
            <Trans>
              {sent} of {all} done
            </Trans>
          )}
        </span>
        <span className="text-muted-foreground">
          {[
            rate && (every ? t`${rate} mails a second · one every ${every}` : t`${rate} mails a second`),
            end && t`about done by ${end}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </p>
      <BroadcastProgress b={b} />
    </div>
  )
}

export function SendingBanner({ b }: { b: Broadcast }) {
  const { i18n } = useLingui()
  const text = useEnumText()
  const now = useNow(60_000)
  const triggered = b.kind === "triggered"
  if (b.state === "failed")
    return (
      <Alert variant="destructive">
        <CircleAlertIcon />
        <AlertDescription>
          <Trans>Sending stopped and cannot go on, for example because its channel was removed.</Trans>
          {b.state_detail && <p>{b.state_detail}</p>}
        </AlertDescription>
      </Alert>
    )
  if (b.state === "scheduled" && b.scheduled_at) {
    const at = new Date(b.scheduled_at)
    const local = `${zonedDateTime(b.scheduled_at, b.timezone, i18n.locale)} ${zoneLabel(b.timezone, at, i18n.locale)}`
    const utc = utcLine(b.scheduled_at, i18n.locale)
    const closed = !!b.window_opens_at && Date.parse(b.window_opens_at) > Math.max(now, at.getTime())
    return (
      <div className="flex flex-col gap-1">
        {closed ? (
          <Waits b={b} now={now} />
        ) : (
          <p className="text-lg font-semibold">
            {triggered ? <Trans>Starts on {local}</Trans> : <Trans>Sends on {local}</Trans>}
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          {triggered ? (
            <Trans>{utc} UTC. Nobody is counted until then; you can go back to the draft until it starts.</Trans>
          ) : closed ? (
            <Trans>The recipients are taken then; you can go back to the draft until it starts.</Trans>
          ) : (
            <Trans>{utc} UTC. The recipients are taken then; you can go back to the draft until it starts.</Trans>
          )}
        </p>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3 empty:hidden">
      {!triggered && ["preparing", "sending", "paused"].includes(b.state) && <Sending b={b} now={now} />}
      {b.state === "paused" && (
        <Alert>
          <CirclePauseIcon className="text-warn" />
          <AlertDescription>
            {b.pause_reason && <p>{text.pauseReason[b.pause_reason]}</p>}
            {b.state_detail && (
              <pre dir="ltr" className="max-h-40 overflow-auto whitespace-pre-wrap">
                {b.state_detail}
              </pre>
            )}
            {triggered && (
              <p>
                <Trans>
                  Nothing is sent while it is paused, but people who sign in are still counted, so nobody is missed.
                </Trans>
              </p>
            )}
          </AlertDescription>
        </Alert>
      )}
      {["sending", "paused", "active"].includes(b.state) && <Waits b={b} now={now} />}
    </div>
  )
}
