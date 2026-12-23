import { Trans, useLingui } from "@lingui/react/macro"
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
  const { t } = useLingui()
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
  const status = (STATUS_VIEWS as readonly string[]).includes(address.view) && !address.saved
  const people: [string, string, number | undefined][] = [
    ["me", t`Assigned to you`, counts?.mine],
    ["unassigned", t`Unassigned`, counts?.unassigned],
    ["", t`All conversations`, counts?.all],
  ]
  const value = address.saved?.id ?? (status ? `assignee:${address.assignee ?? ""}` : address.view)
  const items = (list: readonly InboxView[]) =>
    list.map((v) => (
      <DropdownMenuRadioItem closeOnClick key={v} value={v}>
        {names[v]}
        {!!count[v] && <DropdownMenuShortcut>{count[v]}</DropdownMenuShortcut>}
      </DropdownMenuRadioItem>
    ))
  const pick = (v: string) => {
    if (v.startsWith("assignee:")) {
      const assignee = v.slice("assignee:".length) || undefined
      void navigate(address.href({ view: status ? address.view : undefined, assignee }))
    } else void navigate(address.href(v === "automatic" ? toAutomatic() : { view: v }))
  }
  return (
    <>
      <DropdownMenuRadioGroup value={value} onValueChange={pick}>
        {people.map(([key, label, n]) => (
          <DropdownMenuRadioItem closeOnClick key={key} value={`assignee:${key}`}>
            {label}
            {!!n && <DropdownMenuShortcut>{n}</DropdownMenuShortcut>}
          </DropdownMenuRadioItem>
        ))}
        <DropdownMenuSeparator />
        {items(["all", ...(ai ? (["ai"] as const) : []), ...(mail ? (["automatic"] as const) : []), ...OTHERS])}
        <DropdownMenuSeparator />
        {views.list.length > 0 && (
          <DropdownMenuGroup>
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
      <DropdownMenuGroup>
        <DropdownMenuItem onClick={views.add}>
          <Trans>Save as view</Trans>
        </DropdownMenuItem>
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
      {onSelect && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onSelect}>
            <Trans>Select conversations</Trans>
          </DropdownMenuItem>
        </>
      )}
    </>
  )
}
