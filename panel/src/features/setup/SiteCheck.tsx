import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, TriangleAlertIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { usePatchChannel } from "@/features/settings/products/channelQueries"
import type { Channel } from "@/lib/api"
import { toast } from "@/lib/toast"

const hostOf = (origin: string) => origin.replace(/^https?:\/\//, "")

function Refused({ channel, origin }: { channel: Channel; origin: string }) {
  const { t } = useLingui()
  const patch = usePatchChannel(channel)
  const chat = channel.chat!
  const host = hostOf(origin)
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-warn/30 bg-warn/5 p-3 text-sm">
      <div className="flex items-start gap-3">
        <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" />
        <span className="min-w-0 flex-1 break-words">
          <Trans>
            <span className="font-medium">{host}</span> is not among the allowed sites; the chat cannot start
            conversations there.
          </Trans>
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={patch.isPending}
          onClick={() =>
            patch.mutate(
              {
                chat: {
                  allowed_origins: [...chat.allowed_origins, origin],
                  allow_anonymous: chat.allow_anonymous,
                  ask_email_offline: chat.ask_email_offline,
                  greeting: chat.greeting,
                  launcher: chat.launcher,
                  discussions: chat.discussions,
                  announce_updates: chat.announce_updates,
                },
              },
              { onSuccess: () => toast(t`${host} added to the allowed sites`) }
            )
          }
        >
          <Trans>Add the site</Trans>
        </Button>
      </div>
      {patch.error && <ErrorAlert error={patch.error} />}
    </div>
  )
}

export function SiteCheck({ channel }: { channel: Channel }) {
  const { i18n } = useLingui()
  const seen = channel.origins_seen ?? []
  const loaded = seen.find((o) => o.allowed)
  const refused = seen.filter((o) => !o.allowed && !channel.chat?.allowed_origins.includes(o.origin))
  const host = loaded ? hostOf(loaded.origin) : ""
  const time = loaded
    ? new Intl.DateTimeFormat(i18n.locale, { hour: "numeric", minute: "2-digit" }).format(new Date(loaded.last_seen_at))
    : ""
  return (
    <>
      <div className="flex items-center gap-3 rounded-lg border p-3">
        {loaded ? (
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-good/10 text-good">
            <CheckIcon className="size-4" />
          </span>
        ) : (
          <Spinner className="size-6 shrink-0 text-muted-foreground" />
        )}
        <div className="flex min-w-0 flex-1 flex-col text-sm" role="status">
          <span className="font-medium">
            <Trans>The chat loads on your site</Trans>
          </span>
          <span className="break-words text-muted-foreground">
            {loaded ? (
              <Trans>
                The chat loaded on {host} · {time}
              </Trans>
            ) : (
              <Trans>Waiting for the first visitor. After adding the code, open your site in a tab.</Trans>
            )}
          </span>
        </div>
      </div>
      {channel.chat && refused.map((o) => <Refused key={o.origin} channel={channel} origin={o.origin} />)}
    </>
  )
}
