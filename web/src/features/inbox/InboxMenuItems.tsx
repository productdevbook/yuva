import { Trans } from "@lingui/react/macro"
import {
  AtSignIcon,
  BookmarkIcon,
  BookmarkPlusIcon,
  CalendarClockIcon,
  CodeIcon,
  FileTextIcon,
  FilterIcon,
  InboxIcon,
  MailPlusIcon,
  PencilIcon,
  RefreshCwIcon,
  SendIcon,
  ShieldAlertIcon,
  SparklesIcon,
  StarIcon,
  Trash2Icon,
  type LucideIcon,
} from "lucide-react"
import { Link } from "react-router"

import { MenuPopup } from "@/components/common/MenuPopup"
import { keyLabel, SHORTCUTS } from "@/components/common/shortcuts"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from "@/components/ui/dropdown-menu"
import type { InboxAddress, InboxView } from "@/features/inbox/address"
import { useViewNames } from "@/features/inbox/InboxMenu"
import type { ViewsMenu } from "@/features/inbox/views/ViewsMenu"
import { useFilterInboxes } from "@/features/mail/folders"
import { useSession } from "@/lib/session"

const icons: Partial<Record<InboxView, LucideIcon>> = {
  all: InboxIcon,
  mentions: AtSignIcon,
  suggested: SparklesIcon,
  starred: StarIcon,
  sent: SendIcon,
  drafts: FileTextIcon,
  scheduled: CalendarClockIcon,
  spam: ShieldAlertIcon,
  trash: Trash2Icon,
}

function Count({ n }: { n?: number }) {
  return n ? <span className="text-caption text-faint tabular-nums">{n}</span> : null
}

function SavedViews({ address, views }: { address: InboxAddress; views: ViewsMenu }) {
  const { current } = views
  return (
    <DropdownMenuGroup data-testid="views-menu">
      <DropdownMenuLabel>
        <Trans>Saved views</Trans>
      </DropdownMenuLabel>
      {views.list.map((v) => (
        <DropdownMenuItem
          key={v.id}
          render={<Link to={address.href({ ...address.cleared, view: v.id, product: undefined })} />}
          aria-current={v.id === current?.id ? "page" : undefined}
          data-testid="view-item"
        >
          <BookmarkIcon />
          <span className="truncate">{v.name}</span>
        </DropdownMenuItem>
      ))}
      <DropdownMenuItem onClick={views.add} data-testid="view-new">
        <BookmarkPlusIcon />
        <Trans>Save as view</Trans>
        <DropdownMenuShortcut>{keyLabel(SHORTCUTS.saveView).join(" ")}</DropdownMenuShortcut>
      </DropdownMenuItem>
      {views.editable && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={views.edit} data-testid="view-edit">
            <PencilIcon />
            <Trans>Edit view</Trans>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={views.update} data-testid="view-update">
            <RefreshCwIcon />
            <Trans>Update the view from this list</Trans>
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={views.remove} data-testid="view-delete">
            <Trash2Icon />
            <Trans>Delete view</Trans>
          </DropdownMenuItem>
        </>
      )}
    </DropdownMenuGroup>
  )
}

export default function InboxMenuItems({
  address,
  views,
  count,
  onForm,
}: {
  address: InboxAddress
  views: ViewsMenu
  count: Partial<Record<InboxView, number>>
  onForm: () => void
}) {
  const { canManage } = useSession()
  const names = useViewNames()
  const filterable = useFilterInboxes()
  const box = address.scope ? filterable.find((i) => address.scope?.inboxes.some((x) => x.id === i.id)) : filterable[0]
  const menu: InboxView[] = ["all", "mentions", "suggested", "starred", "sent", "drafts", "scheduled", "spam"]
  if (canManage) menu.push("trash")
  return (
    <MenuPopup align="end" className="max-h-vh-90 w-max max-w-viewport min-w-60 overflow-y-auto whitespace-nowrap">
      {menu.map((view) => {
        const Icon = icons[view]
        return (
          <DropdownMenuItem
            key={view}
            render={<Link to={address.href({ view, q: undefined, seen: undefined, author: undefined })} />}
            aria-current={!address.saved && address.view === view ? "page" : undefined}
            className="aria-[current=page]:font-medium"
            data-testid={`view-${view}`}
          >
            {Icon && <Icon />}
            <span className="flex-1">{names[view]}</span>
            <Count n={count[view]} />
          </DropdownMenuItem>
        )
      })}
      <DropdownMenuSeparator />
      <SavedViews address={address} views={views} />
      <DropdownMenuSeparator />
      {box && (
        <DropdownMenuItem render={<Link to={`/mail/${box.id}/filters`} />} data-testid="open-mail-filters">
          <FilterIcon />
          <Trans>Filters</Trans>
        </DropdownMenuItem>
      )}
      <DropdownMenuItem render={<Link to="/setup/mail" state={{ back: "/inbox" }} />} data-testid="new-mailbox">
        <MailPlusIcon />
        <Trans>New mailbox</Trans>
      </DropdownMenuItem>
      <DropdownMenuItem onClick={onForm} data-testid="feedback-form">
        <CodeIcon />
        <Trans>Feedback form</Trans>
      </DropdownMenuItem>
    </MenuPopup>
  )
}
