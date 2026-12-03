import { useLingui } from "@lingui/react/macro"
import {
  ArchiveIcon,
  CalendarClockIcon,
  ClockIcon,
  FilePenLineIcon,
  FunnelIcon,
  InboxIcon,
  MailsIcon,
  PlusIcon,
  SendIcon,
  StarIcon,
  Trash2Icon,
  type LucideIcon,
} from "lucide-react"

import { SidebarItem, SidebarSection } from "@/components/shell/AppSidebar"
import { SidebarMenu } from "@/components/ui/sidebar"
import {
  mailPath,
  useFilterAccess,
  useFolderLabels,
  useFolders,
  useMailInboxes,
  type Folder,
} from "@/features/mail/folders"
import { useFolderCounts } from "@/features/mail/MailSide"
import { useMailCounts } from "@/features/mail/queries"

const ICONS: Record<Folder, LucideIcon> = {
  inbox: InboxIcon,
  starred: StarIcon,
  snoozed: ClockIcon,
  sent: SendIcon,
  drafts: FilePenLineIcon,
  scheduled: CalendarClockIcon,
  archive: ArchiveIcon,
  trash: Trash2Icon,
}

export function MailNav({ box, folder, onFilters }: { box: string; folder: Folder; onFilters?: boolean }) {
  const { t } = useLingui()
  const labels = useFolderLabels()
  const folders = useFolders()
  const counts = useFolderCounts(box)
  const all = useMailCounts()
  const inboxes = useMailInboxes()
  const filters = useFilterAccess(box)
  return (
    <div className="flex min-h-full flex-col gap-3 px-2 py-3 phone:px-3" data-testid="mail-nav">
      <SidebarSection id="mail-folders" title={t`Folders`}>
        {folders.map((f) => (
          <SidebarItem
            key={f}
            item={{
              key: f,
              label: labels[f],
              icon: ICONS[f],
              to: mailPath(box, f),
              count: counts[f],
              testId: `mail-folder-${f}`,
            }}
            active={!onFilters && folder === f}
          />
        ))}
      </SidebarSection>
      <SidebarSection id="mail-boxes" title={t`Mailboxes`}>
        <SidebarItem
          item={{
            key: "all",
            label: t`All mail`,
            icon: MailsIcon,
            to: mailPath("all", folder),
            count: all?.all,
            testId: "mail-box-all",
          }}
          active={box === "all"}
        />
        {inboxes.map((i) => (
          <SidebarItem
            key={i.id}
            item={{
              key: i.id,
              label: i.name,
              color: i.branding.color ?? "",
              title: i.mailbox?.addresses[0],
              to: mailPath(i.id, folder),
              count: all?.inboxes.find((c) => c.id === i.id)?.count,
              testId: "mail-box-option",
            }}
            active={box === i.id}
          />
        ))}
        <SidebarItem
          item={{
            key: "new",
            label: t`New mailbox`,
            icon: PlusIcon,
            to: "/setup/mail",
            state: { back: "/mail" },
            testId: "mail-box-new",
          }}
          active={false}
        />
      </SidebarSection>
      {filters && (
        <SidebarMenu className="mt-auto">
          <SidebarItem
            item={{
              key: "filters",
              label: t`Filters`,
              icon: FunnelIcon,
              to: `/mail/${box}/filters`,
              testId: "mail-filters-link",
            }}
            active={!!onFilters}
          />
        </SidebarMenu>
      )}
    </div>
  )
}
