import { Link } from "react-router"

import { cn } from "@/lib/utils"

export type SideNavItem = {
  key: string
  to: string
  label: string
  icon?: React.ReactNode
  count?: React.ReactNode
}

export type SideNavGroup = { label?: string; items: SideNavItem[]; note?: React.ReactNode }

export function SideNav({
  label,
  groups,
  current,
  sticky = true,
}: {
  label: string
  groups: SideNavGroup[]
  current: string | null
  sticky?: boolean
}) {
  return (
    <nav
      aria-label={label}
      className={cn(
        "flex flex-col gap-3 max-md:-mx-4 max-md:flex-row max-md:overflow-x-auto max-md:border-b max-md:px-4 max-md:pb-2 max-md:[scrollbar-width:none]",
        sticky && "md:sticky md:top-6"
      )}
    >
      {groups.map((g, n) => (
        <div
          key={g.label ?? n}
          className={cn(
            "flex flex-col gap-0.5 max-md:flex-row",
            n > 0 && "md:border-t md:pt-3 max-md:border-s max-md:ps-2"
          )}
        >
          {g.label && <h2 className="px-2 pb-1 text-xs font-medium text-muted-foreground max-md:hidden">{g.label}</h2>}
          {g.items.map((i) => {
            const here = i.key === current
            return (
              <Link
                key={i.key}
                to={i.to}
                aria-current={here ? "page" : undefined}
                className={cn(
                  "relative flex h-8 shrink-0 items-center gap-2 rounded-md px-2 max-md:h-10 text-sm whitespace-nowrap outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground",
                  here && "bg-muted font-medium"
                )}
              >
                {here && (
                  <span
                    aria-hidden
                    className="absolute bg-primary max-md:inset-x-2 max-md:-bottom-2 max-md:h-0.5 md:inset-y-1.5 md:-start-2 md:w-1 md:rounded-full"
                  />
                )}
                {i.icon}
                <span className="min-w-0 flex-1 truncate">{i.label}</span>
                {i.count !== undefined && i.count !== null && i.count !== 0 && (
                  <span className="rounded-full bg-foreground/5 px-1.5 text-xs leading-5 font-medium tabular-nums">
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
