import { Trans, useLingui } from "@lingui/react/macro"
import { BanIcon, ClockIcon, ShieldAlertIcon } from "lucide-react"
import { Link } from "react-router"

import { Notice, ProgressBar } from "@/components/common"
import { formatDateTime, formatRelative, useEnumText } from "@/components/common/text"
import { keyLabel } from "@/components/common/ShortcutSheet"
import type { Broadcast, BroadcastKind, BroadcastState, Channel, WorkspaceBroadcasts } from "@/lib/api"
import { useSession } from "@/lib/session"
import { clock, utcLine, zoneCity } from "@/lib/zones"
import { ToneChip, type Tone } from "@/components/common/ToneChip"
import { cn } from "@/lib/utils"

export function keyHint(label: string, key: string) {
  return `${label} (${keyLabel(key).join("")})`
}

type SenderState = "ready" | "no_smtp" | "no_from"

export function senderState(ch: Channel): SenderState {
  const e = ch.email
  if (!e || (!e.smtp?.host && !e.broadcast_smtp?.host)) return "no_smtp"
  if ((e.from_address || e.address).startsWith("*@")) return "no_from"
  return "ready"
}

export function useSenderText(): Record<SenderState, string> {
  const { t } = useLingui()
  return {
    ready: t`Ready to send`,
    no_smtp: t`No SMTP account`,
    no_from: t`Catch-all without a From address`,
  }
}

const tones: Record<BroadcastState, Tone> = {
  draft: "quiet",
  scheduled: "info",
  preparing: "violet",
  sending: "violet",
  active: "violet",
  paused: "warn",
  sent: "ok",
  cancelled: "quiet",
  failed: "bad",
}

export function StateBadge({
  state,
  kind,
  className,
}: {
  state: BroadcastState
  kind?: BroadcastKind
  className?: string
}) {
  const { t } = useLingui()
  const text = useEnumText()
  return (
    <ToneChip tone={tones[state]} className={className} testId="broadcast-state">
      {kind === "triggered" && state === "cancelled" ? t`Stopped` : text.broadcastState[state]}
    </ToneChip>
  )
}

const dots: Record<BroadcastState, string> = {
  draft: "bg-muted2",
  scheduled: "bg-brand",
  preparing: "bg-brand",
  sending: "bg-brand",
  active: "bg-brand",
  paused: "bg-warn",
  sent: "bg-ok",
  cancelled: "bg-muted2",
  failed: "bg-bad",
}

export function StateDot({ state, kind }: { state: BroadcastState; kind?: BroadcastKind }) {
  const { t } = useLingui()
  const text = useEnumText()
  const live = state === "sending" || state === "preparing" || state === "active"
  const label = kind === "triggered" && state === "cancelled" ? t`Stopped` : text.broadcastState[state]
  return (
    <span className="inline-flex size-4 items-center justify-center" title={label} data-state={state}>
      <span aria-hidden className={cn("size-2 rounded-full", dots[state], live && "animate-pulse")} />
      <span className="sr-only">{label}</span>
    </span>
  )
}

export function progressOf(b: Broadcast) {
  const c = b.counts
  if (b.state === "preparing") return { done: c.prepared ?? 0, total: 0 }
  const done = c.sent + c.failed + c.bounced + c.complained + c.skipped.unsubscribed + c.skipped.cancelled
  return { done: Math.min(done, c.recipients), total: c.recipients }
}

export function BroadcastProgress({ b, className }: { b: Broadcast; className?: string }) {
  const { t } = useLingui()
  const { done, total } = progressOf(b)
  return (
    <ProgressBar
      value={b.state === "preparing" || total === 0 ? undefined : Math.min(100, (done / total) * 100)}
      label={t`Progress`}
      tone={b.state === "paused" ? "warn" : "brand"}
      className={className}
      testId="broadcast-progress"
    />
  )
}

export function useNumber() {
  const { i18n } = useLingui()
  const fmt = new Intl.NumberFormat(i18n.locale)
  return (n: number) => fmt.format(n)
}

export function usePercent() {
  const { i18n } = useLingui()
  const fmt = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 1 })
  return (n: number) => fmt.format(n)
}

export function WaitingLine({ until, zone }: { until: string; zone: string }) {
  const { i18n } = useLingui()
  const time = clock(new Date(until), zone, i18n.locale)
  const city = zoneCity(zone)
  return (
    <p className="flex items-start gap-1.5 text-body text-muted-foreground" data-testid="broadcast-waiting">
      <ClockIcon className="mt-0.5 size-4 shrink-0 text-warn" />
      <span>
        <Trans>
          Daily limit reached · continues at {time} {city} time
        </Trans>
      </span>
    </p>
  )
}

export function WindowLine({ opens, zone }: { opens: string; zone: string }) {
  const { i18n } = useLingui()
  const time = clock(new Date(opens), zone, i18n.locale)
  const city = zoneCity(zone)
  const relative = formatRelative(opens, i18n.locale)
  return (
    <p className="flex items-start gap-1.5 text-body text-muted-foreground" data-testid="broadcast-window-closed">
      <ClockIcon className="mt-0.5 size-4 shrink-0 text-warn" />
      <span>
        <Trans>
          Waiting for sending hours · opens at {time} {city} time ({relative})
        </Trans>
      </span>
    </p>
  )
}

export function PaceLine({ at }: { at: string }) {
  const { i18n } = useLingui()
  const local = formatDateTime(at, i18n.locale)
  const utc = utcLine(at, i18n.locale)
  return (
    <p className="flex items-start gap-1.5 text-body text-muted-foreground" data-testid="broadcast-pace-next">
      <ClockIcon className="mt-0.5 size-4 shrink-0 text-faint" />
      <span>
        <Trans>
          Next mail on {local} ({utc} UTC), at this broadcast’s pace.
        </Trans>
      </span>
    </p>
  )
}

export function useBroadcastsStatus(): WorkspaceBroadcasts | undefined {
  return useSession().membership.workspace.broadcasts
}

export function StatusNotice({ settingsLink = true, className }: { settingsLink?: boolean; className?: string }) {
  const s = useBroadcastsStatus()
  const { membership } = useSession()
  const owner = membership.role === "owner"
  if (!s) return null
  const reason = s.reason
  const link = settingsLink && (
    <Link
      to="/settings/workspace"
      className="w-fit text-brand underline-offset-4 hover:underline"
      data-testid="broadcasts-status-link"
    >
      <Trans>Open the workspace settings</Trans>
    </Link>
  )
  if (s.mode === "off")
    return (
      <Notice icon={BanIcon} className={className} data-testid="broadcasts-off">
        <p>
          <Trans>
            Broadcasts are turned off on this server. Lists and their forms still work, so you can collect subscribers.
          </Trans>
        </p>
      </Notice>
    )
  if (s.status === "approval_required")
    return (
      <Notice tone="warning" icon={ShieldAlertIcon} className={className} data-testid="broadcasts-approval-required">
        <p>
          {owner ? (
            <Trans>
              This server sends broadcasts for a workspace once its operator approves it. Tell them about your mail to
              ask. Until then you can build lists, designs and drafts and send tests.
            </Trans>
          ) : (
            <Trans>
              This server sends broadcasts for a workspace once its operator approves it. An owner of the workspace can
              ask. Until then you can build lists, designs and drafts and send tests.
            </Trans>
          )}
        </p>
        {owner && link}
      </Notice>
    )
  if (s.status === "approval_requested")
    return (
      <Notice icon={ClockIcon} className={className} data-testid="broadcasts-approval-requested">
        <p>
          <Trans>
            The server’s operator has your request to send broadcasts. You can schedule them once it is approved.
          </Trans>
        </p>
      </Notice>
    )
  if (s.status === "suspended")
    return (
      <Notice tone="danger" icon={BanIcon} className={className} data-testid="broadcasts-suspended">
        <p>
          <Trans>This workspace may not send broadcasts for now. Running broadcasts are paused.</Trans>
        </p>
        {reason && <p className="text-muted-foreground">{reason}</p>}
        {link}
      </Notice>
    )
  return null
}
