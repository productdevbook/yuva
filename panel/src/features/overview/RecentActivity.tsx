import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { BookOpenIcon, CircleCheckIcon, MegaphoneIcon, ActivityIcon, StarIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { Side } from "@/components/Side"
import { api, unwrap } from "@/lib/api"
import { formatShort } from "@/lib/format"
import type { components } from "@/lib/schema.gen"
import { useSession } from "@/lib/session"

type Item = components["schemas"]["ActivityItem"]

const ICONS = {
  "conversation.closed": CircleCheckIcon,
  "conversation.rated": StarIcon,
  "incident.updated": ActivityIcon,
  "article.published": BookOpenIcon,
  "broadcast.sent": MegaphoneIcon,
}

function href({ target }: Item) {
  if (target.type === "conversation") return `/inbox/${target.id}`
  if (target.type === "broadcast") return `/broadcasts/${target.id}`
  if (target.type === "incident" && target.parent_id) return `/status-pages/${target.parent_id}/incidents/${target.id}`
  if (target.type === "article" && target.parent_id) return `/knowledge/${target.parent_id}/articles/${target.id}`
  return undefined
}

function Text({ item }: { item: Item }) {
  const { t } = useLingui()
  const title = item.target.title || t`Untitled`
  const who = item.actor?.name
  switch (item.kind) {
    case "conversation.closed":
      return who ? (
        <Trans>
          {who} closed “{title}”
        </Trans>
      ) : (
        <Trans>“{title}” was closed</Trans>
      )
    case "conversation.rated":
      return item.detail?.rating === "bad" ? (
        <Trans>“{title}” was rated bad</Trans>
      ) : (
        <Trans>“{title}” was rated good</Trans>
      )
    case "incident.updated":
      return <Trans>The status notice “{title}” was updated</Trans>
    case "article.published":
      return <Trans>The article “{title}” was published</Trans>
    case "broadcast.sent":
      return <Trans>The broadcast “{title}” was sent</Trans>
  }
}

export function RecentActivity({ boxed }: { boxed?: boolean }) {
  const { i18n } = useLingui()
  const { workspaceId: ws } = useSession()
  const list = useQuery({
    queryKey: ["ws", ws, "activity"],
    queryFn: () => unwrap(api.GET("/v1/activity", { params: { query: { limit: 6 } } })),
  })
  const items = list.data?.items ?? []
  if (items.length === 0) return null
  return (
    <Side boxed={boxed} title={<Trans>Recent activity</Trans>}>
      <ul className="flex flex-col gap-2.5">
        {items.map((item) => {
          const Icon = ICONS[item.kind]
          const to = href(item)
          const text = <Text item={item} />
          return (
            <li key={item.id} className="flex items-start gap-2.5">
              <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 break-words">
                {to ? (
                  <Link to={to} className="hover:underline">
                    {text}
                  </Link>
                ) : (
                  text
                )}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{formatShort(item.at, i18n.locale)}</span>
            </li>
          )
        })}
      </ul>
    </Side>
  )
}
