import { Link } from "@hamur/adapter-react"

import { cn } from "@/lib/utils"

export type SideNavItem = {
  key: string
  to: string
  label: string
  icon?: React.ReactNode
  count?: React.ReactNode
}

export type SideNavGroup = { label?: string; items: SideNavItem[]; note?: React.ReactNode }

export function SideNav({ label, groups, current }: { label: string; groups: SideNavGroup[]; current: string | null }) {
  return (
    <nav
      aria-label={label}
      className="flex flex-col gap-3 max-md:-mx-4 max-md:flex-row max-md:overflow-x-auto max-md:border-b max-md:px-4 max-md:pb-2 max-md:[scrollbar-width:none]"
    >
      {groups.map((g, n) => (
        <div
          key={g.label ?? n}
          className={cn("flex flex-col gap-0.5 max-md:flex-row", n > 0 && "max-md:border-s max-md:ps-2")}
        >
          {g.label && <h2 className="px-2 pt-2 pb-1 text-xs font-medium text-ink-quiet max-md:hidden">{g.label}</h2>}
          {g.items.map((i) => {
            const here = i.key === current
            return (
              <Link
                key={i.key}
                to={i.to}
                aria-current={here ? "page" : undefined}
                className={cn(
                  "relative flex h-8 shrink-0 items-center gap-2 rounded-lg px-2 text-sm whitespace-nowrap outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring max-md:h-11 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-quiet",
                  here && "bg-card font-semibold shadow-[0_0_0_1px_var(--line)] hover:bg-card [&_svg]:text-brand"
                )}
              >
                {i.icon}
                <span className="min-w-0 flex-1 truncate">{i.label}</span>
                {i.count !== undefined && i.count !== null && i.count !== 0 && (
                  <span className="min-w-5 rounded-full bg-hover px-1 text-center text-xs leading-[18px] font-semibold tabular-nums">
                    {i.count}
                  </span>
                )}
              </Link>
            )
          })}
          {g.note && <p className="px-2 pt-1 text-xs text-muted-foreground max-md:hidden">{g.note}</p>}
        </div>
      ))}
    </nav>
  )
}
