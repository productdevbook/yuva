import { useLingui } from "@lingui/react/macro"
import { ChartNoAxesColumnIcon, InboxIcon, LayoutGridIcon, MenuIcon, UsersIcon, type LucideIcon } from "lucide-react"
import { Link, useRoute } from "@hamur/adapter-react"

import { useNavSheet } from "@/app/navSheetState"
import { placeAt, scoped, usePlaces } from "@/app/places"
import { useCounts } from "@/features/inbox/queries"
import { useProduct } from "@/lib/products"
import { cn } from "@/lib/utils"

function Face({ icon: Icon, label, count }: { icon: LucideIcon; label: string; count?: number }) {
  const { i18n } = useLingui()
  return (
    <>
      <span className="relative grid h-6 place-items-center">
        <Icon aria-hidden className="size-5" />
        {!!count && (
          <span className="absolute -top-1.5 start-3 h-[18px] min-w-[18px] rounded-full bg-brand px-1 text-center text-xs leading-[18px] font-semibold text-white tabular-nums">
            {new Intl.NumberFormat(i18n.locale, { notation: "compact" }).format(count)}
          </span>
        )}
      </span>
      <span className="max-w-full truncate">{label}</span>
    </>
  )
}

const item =
  "flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs text-ink-quiet outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:font-semibold aria-[current=page]:text-brand aria-expanded:font-semibold aria-expanded:text-brand"

export function TabBar() {
  const { t } = useLingui()
  const { path: pathname } = useRoute()
  const places = usePlaces()
  const product = useProduct().id
  const waiting = useCounts(undefined, null).data?.all ?? 0
  const [open, show] = useNavSheet()
  const place = placeAt(places, pathname)?.key
  const tabs: { key: string; to: string; icon: LucideIcon; label: string; count?: number; on: boolean }[] = [
    { key: "overview", to: "/", icon: LayoutGridIcon, label: t`Overview`, on: place === "overview" },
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
    <nav
      aria-label={t`Main menu`}
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)] sm:hidden"
    >
      <div className="grid h-16 grid-cols-5">
        {tabs.map((tab) => (
          <Link key={tab.key} to={tab.to} aria-current={tab.on ? "page" : undefined} className={item}>
            <Face icon={tab.icon} label={tab.label} count={tab.count} />
          </Link>
        ))}
        <button type="button" aria-expanded={open} className={cn(item, "cursor-pointer")} onClick={() => show(!open)}>
          <Face icon={MenuIcon} label={t({ message: "More", context: "tab bar" })} />
        </button>
      </div>
    </nav>
  )
}
