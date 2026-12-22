import { Trans } from "@lingui/react/macro"
import { useRouter } from "@hamur/adapter-react"

import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from "@/components/ui/dropdown-menu"
import { STATUS_VIEWS, toAutomatic, type InboxAddress, type InboxView } from "@/features/inbox/address"
import { useAiView } from "@/features/inbox/InboxNav"
import { useCounts, useDrafts, useMentions } from "@/features/inbox/queries"
import type { ViewActions } from "@/features/inbox/views/useViewActions"
import { useViewNames } from "@/features/inbox/viewNames"
import { useInboxes } from "@/lib/workspace"

const OTHERS: InboxView[] = ["mentions", "suggested", "starred", "sent", "drafts", "scheduled", "spam", "trash"]

export function ViewMenuItems({
  address,
  views,
  onSelect,
}: {
  address: InboxAddress
  views: ViewActions
  onSelect?: () => void
}) {
  const { navigate } = useRouter()
  const names = useViewNames()
  const counts = useCounts(undefined, null, address.product).data
  const count: Partial<Record<InboxView, number>> = {
    mentions: Number(useMentions().data?.pages[0]?.unseen ?? 0),
    suggested: Number(useDrafts({}).data?.pages[0]?.total ?? 0),
    automatic: counts?.automatic,
    spam: counts?.spam,
    trash: counts?.trash,
  }
  const ai = useAiView(address)
  const mail = useInboxes().data?.some((i) => i.purpose === "mail")
  const items = (list: readonly InboxView[]) =>
    list.map((v) => (
      <DropdownMenuRadioItem closeOnClick key={v} value={v}>
        {names[v]}
        {!!count[v] && <DropdownMenuShortcut>{count[v]}</DropdownMenuShortcut>}
      </DropdownMenuRadioItem>
    ))
  return (
    <>
      <DropdownMenuRadioGroup
        value={address.saved?.id ?? address.view}
        onValueChange={(view: string) => void navigate(address.href(view === "automatic" ? toAutomatic() : { view }))}
      >
        {items(STATUS_VIEWS)}
        <DropdownMenuSeparator />
        {items(["all", ...(ai ? (["ai"] as const) : []), ...(mail ? (["automatic"] as const) : []), ...OTHERS])}
        {views.list.length > 0 && (
          <DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>
              <Trans>Saved views</Trans>
            </DropdownMenuLabel>
            {views.list.map((v) => (
              <DropdownMenuRadioItem closeOnClick key={v.id} value={v.id}>
                <span className="truncate">{v.name}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuGroup>
        )}
      </DropdownMenuRadioGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        {onSelect && (
          <DropdownMenuItem onClick={onSelect}>
            <Trans>Select conversations</Trans>
          </DropdownMenuItem>
        )}
        {views.add && (
          <DropdownMenuItem onClick={views.add}>
            <Trans>Save as view</Trans>
          </DropdownMenuItem>
        )}
        {views.editable && (
          <>
            <DropdownMenuItem onClick={views.edit}>
              <Trans>Edit view</Trans>
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={views.remove}>
              <Trans>Delete view</Trans>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuGroup>
    </>
  )
}
