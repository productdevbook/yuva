import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Card, CardFoot, CardRow } from "@/components/SettingsCard"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useLatestChannel, usePatchChannel } from "@/features/settings/products/channelQueries"
import { chatChannelInput, chatForm, MAX_ORIGINS } from "@/features/settings/products/chatForm"
import type { Channel } from "@/lib/api"
import { formatRelative } from "@/lib/format"
import { useSession } from "@/lib/session"

export function SeenOrigins({ channel }: { channel: Channel }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const patch = usePatchChannel(channel)
  const latest = useLatestChannel(channel)
  const seen = channel.origins_seen
  if (!seen) return null
  const allowed = channel.chat?.allowed_origins ?? []
  const allow = (origin: string) => {
    const stored = latest().chat
    const f = chatForm(stored)
    const input = chatChannelInput({ ...f, origins: `${f.origins}\n${origin}` }, stored)
    if (input.ok) patch.mutate({ chat: input.value })
  }
  return (
    <Card
      bare
      title={<Trans>Where the chat loaded</Trans>}
      text={<Trans>Sites that loaded the chat window in the last 90 days, newest first. Updates live.</Trans>}
    >
      {seen.length === 0 && (
        <CardRow className="justify-center text-[13px] text-muted-foreground">
          <Trans>The chat has not loaded on any site yet. Install it, then open a page with it.</Trans>
        </CardRow>
      )}
      {seen.map((o) => {
        const when = formatRelative(o.last_seen_at, i18n.locale)
        const listed = allowed.includes(o.origin)
        return (
          <CardRow key={o.origin}>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-mono text-[13px]" dir="ltr">
                {o.origin}
              </span>
              <span className="text-[13px] text-muted-foreground">
                <Trans>last seen {when}</Trans>
              </span>
            </span>
            {o.allowed ? (
              <Badge variant="outline">
                <span aria-hidden className="size-2 rounded-full bg-good" />
                <Trans>Chat loaded</Trans>
              </Badge>
            ) : (
              <Badge variant="outline" className="border-warn/40 text-warn">
                <Trans>Site not allowed</Trans>
              </Badge>
            )}
            {!o.allowed && !listed && canManage && (
              <Button
                variant="outline"
                size="sm"
                className="max-sm:h-10"
                aria-label={t`Allow ${o.origin}`}
                disabled={patch.isPending || allowed.length >= MAX_ORIGINS}
                onClick={() => allow(o.origin)}
              >
                <Trans>Allow</Trans>
              </Button>
            )}
          </CardRow>
        )
      })}
      {patch.error ? (
        <div className="px-4 pb-3">
          <ErrorAlert error={patch.error} />
        </div>
      ) : null}
      <CardFoot
        note={
          <Trans>
            A refused site tried to open the chat but is not in the website addresses. Allow adds it there at once.
          </Trans>
        }
      />
    </Card>
  )
}
