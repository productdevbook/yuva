import { useLingui } from "@lingui/react/macro"
import {
  BanIcon,
  Building2Icon,
  ClockIcon,
  CopyIcon,
  GlobeIcon,
  InboxIcon,
  SlidersHorizontalIcon,
  UploadIcon,
  UserRoundCheckIcon,
  UsersIcon,
} from "lucide-react"

import { SideNav, type SideNavGroup } from "@/components/SideNav"
import type { PeopleTab } from "@/features/contact/directory"
import { useSession } from "@/lib/session"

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
}: {
  current: string
  at: (change: Record<string, string>) => string
  duplicates: number
}) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const names = usePeopleNames()
  const groups: SideNavGroup[] = [
    {
      items: [
        { key: "all", to: at({}), label: names.all, icon: <UsersIcon /> },
        { key: "customers", to: at({ tab: "customers" }), label: names.customers, icon: <UserRoundCheckIcon /> },
        { key: "visitors", to: at({ tab: "visitors" }), label: names.visitors, icon: <GlobeIcon /> },
        { key: "open", to: at({ open: "1" }), label: names.open, icon: <InboxIcon /> },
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
