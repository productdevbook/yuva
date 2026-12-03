import { useLingui } from "@lingui/react/macro"
import { EllipsisIcon } from "lucide-react"
import { Link } from "react-router"

import { useAppNav, type AppItem } from "@/components/shell/appNav"
import { Button } from "@/components/ui/button"

const tabClass =
  "relative h-full min-w-0 flex-1 flex-col gap-0.5 rounded-none px-0.5 font-medium tracking-tight text-faint hover:bg-transparent aria-[current=page]:text-foreground"

function Badge({ n }: { n?: number }) {
  if (!n) return null
  return (
    <span className="absolute top-1.5 start-1/2 ms-1.5 h-4 min-w-4 rounded-lg bg-warn px-1 text-center text-tiny leading-4 font-semibold text-background tabular-nums">
      {n > 99 ? "99+" : n}
    </span>
  )
}

function Tab({ item, active }: { item: AppItem; active: boolean }) {
  const Icon = item.icon
  return (
    <Button
      variant="ghost"
      render={<Link to={item.to} onClick={item.onSelect} />}
      aria-current={active ? "page" : undefined}
      aria-label={item.countLabel}
      className={tabClass}
      data-testid={`tab-${item.key}`}
    >
      {Icon && <Icon aria-hidden className="size-5" />}
      <span className="max-w-full truncate text-tiny">{item.short ?? item.label}</span>
      <Badge n={item.count} />
    </Button>
  )
}

export function TabBar({ onMore, moreOpen }: { onMore: () => void; moreOpen: boolean }) {
  const { t } = useLingui()
  const nav = useAppNav()
  const shown = nav.tabs.some((i) => i.key === nav.active)
  return (
    <nav
      aria-label={t`Pages`}
      className="flex h-14 shrink-0 items-stretch border-t border-hairline bg-background pb-safe"
      data-testid="tab-bar"
    >
      {nav.tabs.map((item) => (
        <Tab key={item.key} item={item} active={!moreOpen && nav.active === item.key} />
      ))}
      <Button
        variant="ghost"
        onClick={onMore}
        aria-expanded={moreOpen}
        aria-current={moreOpen || (!shown && nav.active) ? "page" : undefined}
        className={tabClass}
        data-testid="tab-more"
      >
        <EllipsisIcon aria-hidden className="size-5" />
        <span className="max-w-full truncate text-tiny">{t`More`}</span>
      </Button>
    </nav>
  )
}
