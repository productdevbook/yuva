import { useLingui } from "@lingui/react/macro"
import { type To } from "react-router"

import { OverflowTabs } from "@/components/common/OverflowTabs"
import { cn } from "@/lib/utils"

export type ViewTab = {
  key: string
  label: string
  to: To
  onSelect?: () => void
  count?: number
  title?: string
  testId?: string
}

const viewTabClass =
  "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md border border-transparent px-2 text-caption whitespace-nowrap text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-muted data-popup-open:text-foreground aria-[current=page]:border-hairline aria-[current=page]:bg-muted aria-[current=page]:text-foreground"

export function ViewTabs({
  tabs,
  current,
  label,
  children,
  className,
}: {
  tabs: ViewTab[]
  current: string
  label?: string
  children?: React.ReactNode
  className?: string
}) {
  const { t } = useLingui()
  return (
    <div
      className={cn(
        "flex h-10 shrink-0 items-center gap-2 border-b border-hairline bg-background px-4 phone:px-3",
        className
      )}
      data-testid="view-tabs"
    >
      <OverflowTabs
        items={tabs}
        current={current}
        label={label ?? t`Views`}
        tabClass={viewTabClass}
        gap="gap-1"
        testId="view-tabs-nav"
        moreTestId="view-tabs-more"
        className="mx-0 min-w-0 flex-1 px-0"
      />
      {children && <div className="flex shrink-0 items-center gap-1">{children}</div>}
    </div>
  )
}
