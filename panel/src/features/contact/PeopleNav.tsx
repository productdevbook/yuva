import { useLingui } from "@lingui/react/macro"
import {
  BanIcon,
  Building2Icon,
  BookmarkIcon,
  ClockIcon,
  CopyIcon,
  GlobeIcon,
  InboxIcon,
  PlusIcon,
  SlidersHorizontalIcon,
  UploadIcon,
  UserRoundCheckIcon,
  UsersIcon,
} from "lucide-react"

import { SideNav, type SideNavGroup } from "@/components/SideNav"
import type { ContactCounts } from "@/features/contact/peopleQueries"
import type { PeopleTab } from "@/features/contact/directory"
import { viewLink } from "@/features/contact/views"
import type { SavedView } from "@/lib/api"
import { useSession } from "@/lib/session"

function viewCount(v: SavedView, number: Intl.NumberFormat) {
  if (v.count === undefined) return undefined
  return v.count_capped ? `${number.format(v.count)}+` : number.format(v.count)
}

export function usePeopleNames(): Record<PeopleTab | "open" | "blocked", string> {
  const { t } = useLingui()
  return {
    all: t`All people`,
    customers: t`Customers`,
    visitors: t`Visitors`,
    open: t`With an open conversation`,
    recent: t`Recently active`,
    blocked: t`Blocked`,
    duplicates: t`Duplicates`,
    companies: t`Companies`,
  }
}

export function PeopleNav({
  current,
  at,
  duplicates,
  counts,
  views,
  save,
}: {
  current: string
  at: (change: Record<string, string>) => string
  duplicates: React.ReactNode
  counts?: ContactCounts
  views: SavedView[]
  save?: string
}) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const names = usePeopleNames()
  const number = new Intl.NumberFormat(i18n.locale)
  const n = (v: number | undefined) => (v === undefined ? undefined : number.format(v))
  const groups: SideNavGroup[] = [
    {
      items: [
        { key: "all", to: at({}), label: names.all, icon: <UsersIcon />, count: n(counts?.total) },
        {
          key: "customers",
          to: at({ tab: "customers" }),
          label: names.customers,
          icon: <UserRoundCheckIcon />,
          count: n(counts?.known),
        },
        {
          key: "visitors",
          to: at({ tab: "visitors" }),
          label: names.visitors,
          icon: <GlobeIcon />,
          count: n(counts?.visitor),
        },
        { key: "open", to: at({ open: "1" }), label: names.open, icon: <InboxIcon />, count: n(counts?.has_open) },
        { key: "recent", to: at({ tab: "recent" }), label: names.recent, icon: <ClockIcon /> },
        { key: "blocked", to: at({ blocked: "1" }), label: names.blocked, icon: <BanIcon /> },
      ],
    },
    {
      items: [
        {
          key: "duplicates",
          to: at({ tab: "duplicates" }),
          label: names.duplicates,
          icon: <CopyIcon />,
          count: duplicates,
        },
        { key: "companies", to: at({ tab: "companies" }), label: names.companies, icon: <Building2Icon /> },
      ],
    },
    ...(views.length > 0 || save
      ? [
          {
            label: t`Saved views`,
            items: [
              ...views.map((v) => ({
                key: `view:${v.id}`,
                to: viewLink(v),
                label: v.name,
                icon: <BookmarkIcon />,
                count: viewCount(v, number),
              })),
              ...(save ? [{ key: "save", to: save, label: t`Save this filter`, icon: <PlusIcon /> }] : []),
            ],
          },
        ]
      : []),
    ...(canManage
      ? [
          {
            label: t`Person data`,
            items: [
              { key: "import", to: "/contacts/import", label: t`Import`, icon: <UploadIcon /> },
              { key: "fields", to: "/settings/fields", label: t`Person fields`, icon: <SlidersHorizontalIcon /> },
            ],
          },
        ]
      : []),
  ]
  return <SideNav label={t`People`} current={current} groups={groups} />
}
