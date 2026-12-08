import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { InboxIcon, KeyRoundIcon, MonitorIcon } from "lucide-react"

import { KindIcon, useKindText, type Kind } from "@/features/setup/kinds"
import { SitePreview } from "@/features/setup/SitePreview"
import type { InboxPurpose } from "@/lib/api"
import type { components } from "@/lib/schema.gen"

type ChannelCreate = components["schemas"]["ChannelCreate"]

export function siteHost(origins: string[] | undefined, fallback: string) {
  const first = origins?.[0]
  if (!first) return fallback
  try {
    return new URL(first).host
  } catch {
    return first
  }
}

export function SetupPreview({
  name,
  color,
  kind,
  live,
  purpose,
  body,
  fresh,
}: {
  name: string
  color: string
  kind: Kind
  live: boolean
  purpose: InboxPurpose
  body: ChannelCreate | null
  fresh: boolean
}) {
  const { t } = useLingui()
  const text = useKindText()
  const origins = body?.chat?.allowed_origins
  const chat = kind === "chat" || kind === "docs"
  const n = origins?.length ?? 0
  const facts = [
    ...(chat && n > 0 ? [plural(n, { one: "# site", other: "# sites" })] : []),
    ...(chat ? [live ? t`live` : t`async`] : []),
    ...(chat && body?.chat?.allow_anonymous ? [t`open to anonymous visitors`] : []),
  ].join(" · ")
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      {chat && (
        <>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <MonitorIcon className="size-4 shrink-0" />
            <Trans>Visitors see it on your site like this</Trans>
          </p>
          <SitePreview name={name} color={color} host={siteHost(origins, "example.com")} live={live} />
          <p className="text-sm text-muted-foreground">
            <Trans>
              The name and colour come from the product step. In live mode the team members online and who is typing
              show; in async mode the chat says when you usually reply.
            </Trans>
          </p>
        </>
      )}
      <div className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-sm">
        <span className="text-xs text-muted-foreground">
          <Trans>When you press Create channel</Trans>
        </span>
        {fresh && (
          <p className="flex items-center gap-2">
            <InboxIcon className="size-4 shrink-0 text-muted-foreground" />
            <span>
              <Trans>
                <b className="font-medium">{name || "—"}</b> inbox
              </Trans>{" "}
              · {purpose === "mail" ? t`Team mail` : t`Support`}
            </span>
          </p>
        )}
        <p className="flex items-center gap-2 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground">
          <KindIcon kind={kind} />
          <span>
            <b className="font-medium">{text[kind][0]}</b>
            {facts && ` · ${facts}`}
          </span>
        </p>
        {kind !== "email" && kind !== "api" && (
          <p className="flex items-center gap-2">
            <KeyRoundIcon className="size-4 shrink-0 text-muted-foreground" />
            <span>
              <b className="font-medium">
                <Trans>Channel key</Trans>
              </b>{" "}
              · <Trans>comes built into the code in the install step</Trans>
            </span>
          </p>
        )}
      </div>
    </div>
  )
}
