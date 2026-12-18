import { useLingui } from "@lingui/react/macro"
import { BellIcon, InboxIcon, LayoutGridIcon, MenuIcon, UsersIcon, type LucideIcon } from "lucide-react"
import { Link, useRoute } from "@hamur/adapter-react"

import { useNavSheet } from "@/app/navSheetState"
import { placeAt, scoped, usePlaces } from "@/app/places"
import { useCounts } from "@/features/inbox/queries"
import { useFeedUnread } from "@/features/notifications/queries"
import { useProduct } from "@/lib/products"
import { cn } from "@/lib/utils"

function Face({ icon: Icon, label, count }: { icon: LucideIcon; label: string; count?: number }) {
  const { i18n } = useLingui()
  return (
    <>
      <span className="relative grid h-6 place-items-center">
        <Icon aria-hidden className="size-5" />
        {!!count && (
          <span className="absolute -top-1.5 start-3 min-w-5 rounded-full bg-primary px-1.5 text-center text-[10px] leading-4 font-semibold text-primary-foreground tabular-nums">
            {new Intl.NumberFormat(i18n.locale, { notation: "compact" }).format(count)}
          </span>
        )}
      </span>
      <span className="max-w-full truncate">{label}</span>
    </>
  )
}

const item =
  "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 pt-1 text-[11px] font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:text-primary"

export function TabBar() {
  const { t } = useLingui()
  const { path: pathname } = useRoute()
  const places = usePlaces()
  const product = useProduct().id
  const waiting = useCounts(undefined, null).data?.all ?? 0
  const unread = useFeedUnread().data ?? 0
  const [, show] = useNavSheet()
  const place = placeAt(places, pathname)?.key
  const tabs: { key: string; to: string; icon: LucideIcon; label: string; count?: number; on: boolean }[] = [
    { key: "overview", to: "/", icon: LayoutGridIcon, label: t`Overview`, on: place === "overview" },
    {
      key: "inbox",
      to: scoped("/inbox", product),
      icon: InboxIcon,
      label: t`Inbox`,
      count: waiting,
      on: place === "inbox",
    },
    { key: "people", to: scoped("/contacts", product), icon: UsersIcon, label: t`People`, on: place === "people" },
    {
      key: "notifications",
      to: "/notifications",
      icon: BellIcon,
      label: t`Notifications`,
      count: unread,
      on: pathname.startsWith("/notifications"),
    },
  ]
  return (
    <nav
      aria-label={t`Places`}
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
    >
      <div className="flex h-14 px-1">
        {tabs.map((tab) => (
          <Link key={tab.key} to={tab.to} aria-current={tab.on ? "page" : undefined} className={item}>
            <Face icon={tab.icon} label={tab.label} count={tab.count} />
          </Link>
        ))}
        <button type="button" className={cn(item, "cursor-pointer")} onClick={() => show(true)}>
          <Face icon={MenuIcon} label={t`More`} />
        </button>
      </div>
    </nav>
  )
}
