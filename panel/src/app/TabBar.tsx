import { useLingui } from "@lingui/react/macro"
import {
  ChartNoAxesColumnIcon,
  InboxIcon,
  LayoutDashboardIcon,
  MenuIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react"
import { Link, useRoute } from "@hamur/adapter-react"

import { useNavSheet } from "@/app/navSheetState"
import { placeAt, scoped, usePlaces } from "@/app/places"
import { useCounts } from "@/features/inbox/queries"
import { useProduct } from "@/lib/products"

export function TabBar() {
  const { t, i18n } = useLingui()
  const { path: pathname } = useRoute()
  const places = usePlaces()
  const product = useProduct().id
  const waiting = useCounts(undefined, null).data?.all ?? 0
  const [open, show] = useNavSheet()
  const place = placeAt(places, pathname)?.key
  const tabs: { key: string; to: string; icon: LucideIcon; label: string; count?: number; on: boolean }[] = [
    { key: "overview", to: "/", icon: LayoutDashboardIcon, label: t`Overview`, on: place === "overview" },
    {
      key: "inbox",
      to: scoped("/inbox", product),
      icon: InboxIcon,
      label: t({ message: "Inbox", context: "tab bar" }),
      count: waiting,
      on: place === "inbox",
    },
    { key: "people", to: scoped("/contacts", product), icon: UsersIcon, label: t`People`, on: place === "people" },
    {
      key: "reports",
      to: scoped("/insights", product),
      icon: ChartNoAxesColumnIcon,
      label: t`Reports`,
      on: place === "insights",
    },
  ]
  return (
    <nav className="y-pbar" aria-label={t`Main menu`}>
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          to={tab.to}
          aria-current={tab.on ? "page" : undefined}
          className={tab.on ? "y-on" : undefined}
        >
          <tab.icon aria-hidden className="y-i" size={20} />
          {!!tab.count && <em>{new Intl.NumberFormat(i18n.locale, { notation: "compact" }).format(tab.count)}</em>}
          {tab.label}
        </Link>
      ))}
      <button type="button" aria-expanded={open} className={open ? "y-on" : undefined} onClick={() => show(!open)}>
        <MenuIcon aria-hidden className="y-i" size={20} />
        {t({ message: "More", context: "tab bar" })}
      </button>
    </nav>
  )
}
