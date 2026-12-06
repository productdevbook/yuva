import { useLingui } from "@lingui/react/macro"
import { EllipsisIcon } from "lucide-react"
import { Link } from "react-router"

import { usePlaces } from "@/components/shell/places"
import { Button } from "@/components/ui/button"
import { useCounts } from "@/features/inbox/queries"

const ON_BAR = ["inbox", "people", "campaigns"]

const tabClass =
  "relative h-full min-w-0 flex-1 flex-col gap-0.5 rounded-none px-0.5 font-medium text-faint hover:bg-transparent aria-[current=page]:text-foreground"

export function TabBar({ onMore, moreOpen }: { onMore: () => void; moreOpen: boolean }) {
  const { t } = useLingui()
  const { places, current } = usePlaces()
  const todo = useCounts(undefined, null).data?.all ?? 0
  const shown = !!current && ON_BAR.includes(current.key)
  return (
    <nav
      aria-label={t`Pages`}
      className="flex h-14 shrink-0 items-stretch border-t border-hairline bg-background pb-safe"
      data-testid="tab-bar"
    >
      {places
        .filter((p) => ON_BAR.includes(p.key))
        .map((p) => (
          <Button
            key={p.key}
            variant="ghost"
            render={<Link to={p.to} />}
            aria-current={!moreOpen && p.key === current?.key ? "page" : undefined}
            className={tabClass}
            data-testid={`tab-${p.key}`}
          >
            <p.icon aria-hidden className="size-5" />
            <span className="max-w-full truncate text-tiny">{p.label}</span>
            {p.key === "inbox" && todo > 0 && (
              <span className="absolute start-1/2 top-1.5 ms-1.5 h-4 min-w-4 rounded-lg bg-brand-solid px-1 text-center text-tiny leading-4 font-semibold text-primary-foreground tabular-nums">
                {todo > 99 ? "99+" : todo}
              </span>
            )}
          </Button>
        ))}
      <Button
        variant="ghost"
        onClick={onMore}
        aria-expanded={moreOpen}
        aria-current={moreOpen || !shown ? "page" : undefined}
        className={tabClass}
        data-testid="tab-more"
      >
        <EllipsisIcon aria-hidden className="size-5" />
        <span className="max-w-full truncate text-tiny">{t`More`}</span>
      </Button>
    </nav>
  )
}
