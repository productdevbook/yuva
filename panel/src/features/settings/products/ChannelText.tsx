import { Trans } from "@lingui/react/macro"
import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { channelState } from "@/features/settings/products/channelState"
import type { Channel } from "@/lib/api"
import { useEnumText } from "@/lib/enums"

export function ChannelStateBadge({ ch }: { ch: Channel }) {
  const state = channelState(ch)
  const bad = state === "taken" || state === "paused" || state === "error"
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
