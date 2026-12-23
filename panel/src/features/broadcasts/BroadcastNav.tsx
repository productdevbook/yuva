import { useLingui } from "@lingui/react/macro"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { useRouter } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import { useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { useQueryString } from "@/hooks/use-query"
import type { Broadcast } from "@/lib/api"
import type { PageAction } from "@/lib/pageActions"
import { useProductInbox } from "@/lib/products"
import { SHORTCUTS } from "@/lib/shortcuts"

export function useNeighbours(b: Broadcast) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const search = useQueryString()
  const inbox = useProductInbox()
  const items = useBroadcasts(inbox, undefined, b.kind).data?.pages.flatMap((p) => p.items) ?? []
  const i = items.findIndex((x) => x.id === b.id)
  const link = (x: Broadcast | undefined) => x && `/broadcasts/${x.id}${search}`
  const prev = link(i > 0 ? items[i - 1] : undefined)
  const next = link(i >= 0 ? items[i + 1] : undefined)
  const actions: PageAction[] = [
    ...(prev
      ? [
          {
            id: "broadcast-previous",
            label: t`Previous broadcast`,
            keys: SHORTCUTS.previous,
            run: () => void navigate(prev),
          },
        ]
      : []),
    ...(next
      ? [{ id: "broadcast-next", label: t`Next broadcast`, keys: SHORTCUTS.next, run: () => void navigate(next) }]
      : []),
  ]
  return { prev, next, actions }
}

export function BroadcastNav({ prev, next }: { prev?: string; next?: string }) {
  const { t } = useLingui()
  if (!prev && !next) return null
  const label = (text: string, key: string) => `${text} (${key})`
  return (
    <span className="flex items-center gap-1">
      <LinkButton
        variant="outline"
        size="icon"
        to={prev ?? ""}
        aria-label={t`Previous broadcast`}
        title={label(t`Previous broadcast`, SHORTCUTS.previous)}
        aria-disabled={!prev || undefined}
        className={prev ? undefined : "pointer-events-none opacity-50"}
      >
        <ChevronLeftIcon className="rtl:rotate-180" />
      </LinkButton>
      <LinkButton
        variant="outline"
        size="icon"
        to={next ?? ""}
        aria-label={t`Next broadcast`}
        title={label(t`Next broadcast`, SHORTCUTS.next)}
        aria-disabled={!next || undefined}
        className={next ? undefined : "pointer-events-none opacity-50"}
      >
        <ChevronRightIcon className="rtl:rotate-180" />
      </LinkButton>
    </span>
  )
}
