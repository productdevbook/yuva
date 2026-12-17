import { Trans } from "@lingui/react/macro"
import { ExternalLinkIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { Side } from "@/components/Side"
import { Skeleton } from "@/components/ui/skeleton"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { channelTabLink } from "@/features/settings/products/channelState"
import { ChannelStateBadge } from "@/features/settings/products/ChannelText"
import type { Inbox } from "@/lib/api"
import { managesInbox } from "@/lib/mailbox"
import { useSession } from "@/lib/session"

const row = "flex min-w-0 items-center gap-2 py-1"
const link = "min-w-0 flex-1 truncate underline-offset-4 outline-none hover:underline focus-visible:underline"

export function ProductAbout({ inbox, domain }: { inbox: Inbox; domain?: string }) {
  const { canManage } = useSession()
  const channels = useInboxChannels(inbox.id)
  const manages = canManage && managesInbox(inbox, true)
  return (
    <Side title={<Trans>About</Trans>}>
      {domain && !domain.includes("*") && (
        <a href={`https://${domain}`} target="_blank" rel="noreferrer" className={`${row} ${link} font-medium`}>
          <span className="truncate">{domain}</span>
          <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        </a>
      )}
      {channels.data ? (
        channels.data.length > 0 ? (
          <ul className="flex flex-col">
            {channels.data.map((ch) => (
              <li key={ch.id} className={row}>
                {manages ? (
                  <Link to={channelTabLink(ch, "settings")} className={link}>
                    {ch.name}
                  </Link>
                ) : (
                  <span className="min-w-0 flex-1 truncate">{ch.name}</span>
                )}
                <ChannelStateBadge ch={ch} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">
            <Trans>No channels yet.</Trans>{" "}
            {canManage && (
              <Link to={`/setup/${inbox.id}`} className="text-foreground underline underline-offset-4">
                <Trans>Add channel</Trans>
              </Link>
            )}
          </p>
        )
      ) : (
        channels.isPending && <Skeleton className="h-16 w-full" />
      )}
    </Side>
  )
}
