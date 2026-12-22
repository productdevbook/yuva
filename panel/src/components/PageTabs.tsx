import { Link } from "@hamur/adapter-react"

import { cn } from "@/lib/utils"

export type PageTab = { key: string; to: string; label: React.ReactNode; count?: React.ReactNode }

export function PageTabs({ label, tabs, current }: { label: string; tabs: PageTab[]; current: string | null }) {
  return (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto border-b [scrollbar-width:none]">
      {tabs.map((tab) => {
        const here = tab.key === current
        return (
          <Link
            key={tab.key}
            to={tab.to}
            aria-current={here ? "page" : undefined}
            className={cn(
              "relative inline-flex h-10 shrink-0 items-center gap-2 px-2 font-medium whitespace-nowrap text-ink-quiet outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-sm:h-11",
              here &&
                "font-semibold text-ink after:absolute after:inset-x-1 after:-bottom-px after:h-0.5 after:rounded-full after:bg-brand"
            )}
          >
            {tab.label}
            {tab.count}
          </Link>
        )
      })}
    </nav>
  )
}
