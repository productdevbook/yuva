import { Trans, useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react"

import { AttentionCard } from "@/components/SettingsCard"
import { Badge } from "@/components/ui/badge"
import { channelState, sendingFailure } from "@/features/settings/products/channelState"
import type { Channel } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatDateTime } from "@/lib/format"

export function ChannelStateBadge({ ch }: { ch: Channel }) {
  const state = sendingFailure(ch) ? "failing" : channelState(ch)
  const bad = state === "failing" || state === "taken" || state === "paused" || state === "error"
  return (
    <Badge variant="outline">
      {state === "ok" ? (
        <CircleCheckIcon className="text-good" />
      ) : (
        <TriangleAlertIcon className={bad ? "text-late" : "text-warn"} />
      )}
      {
        {
          ok: <Trans>Live</Trans>,
          failing: <Trans>Sending fails</Trans>,
          receive: <Trans>Receives only</Trans>,
          unproven: <Trans>Address not verified</Trans>,
          taken: <Trans>Address lost</Trans>,
          paused: <Trans>Paused</Trans>,
          identity_missing: <Trans>Check DNS</Trans>,
          error: <Trans>Sending error</Trans>,
        }[state]
      }
    </Badge>
  )
}

export function SendingFailure({ ch, named, action }: { ch: Channel; named?: boolean; action?: React.ReactNode }) {
  const { i18n } = useLingui()
  const failure = sendingFailure(ch)
  if (!failure) return null
  const since = failure.failing_since ? formatDateTime(failure.failing_since, i18n.locale) : ""
  const at = failure.last_error_at ? formatDateTime(failure.last_error_at, i18n.locale) : ""
  const error = failure.last_error
  return (
    <AttentionCard
      tone="bad"
      title={
        <span className="wrap-anywhere">
          {named && (
            <>
              <bdi>{ch.name}</bdi>
              {" · "}
            </>
          )}
          <Trans>Sending fails since {since}</Trans>
        </span>
      }
      text={
        error && (
          <span className="wrap-anywhere">
            <Trans>
              Last error ({at}): <bdi>{error}</bdi>
            </Trans>
          </span>
        )
      }
      note={<Trans>This notice goes away when a mail is sent again or the SMTP account changes.</Trans>}
      action={action}
    />
  )
}

export function ChannelSummary({ ch }: { ch: Channel }) {
  const text = useEnumText()
  if (ch.email)
    return (
      <>
        {ch.email.address}
        {" · "}
        {ch.email.smtp ? (
          <Trans>sends through {ch.email.smtp.host}</Trans>
        ) : (
          <Trans>receives only, no SMTP account</Trans>
        )}
      </>
    )
  if (ch.chat) {
    const more = ch.chat.allowed_origins.length - 1
    return (
      <>
        {ch.chat.allowed_origins[0]}
        {more > 0 && ` +${more}`}
        {" · "}
        {ch.chat.allow_anonymous ? <Trans>anonymous visitors allowed</Trans> : <Trans>signed-in users only</Trans>}
      </>
    )
  }
  if (ch.app)
    return (
      <>
        {ch.app.platforms.map((p) => text.platform[p]).join(", ")}
        {" · "}
        {ch.app.allow_anonymous ? <Trans>anonymous users allowed</Trans> : <Trans>signed-in users only</Trans>}
      </>
    )
  const count = Object.keys(ch.settings).length
  return count === 0 ? (
    <Trans>No settings</Trans>
  ) : count === 1 ? (
    <Trans>1 setting</Trans>
  ) : (
    <Trans>{count} settings</Trans>
  )
}
