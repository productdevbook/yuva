import { Link } from "react-router"

import { cn } from "@/lib/utils"

export type SideNavGroup = { label?: string; items: { key: string; to: string; label: string }[] }

export function SideNav({ label, groups, current }: { label: string; groups: SideNavGroup[]; current: string | null }) {
  return (
    <nav
      aria-label={label}
      className="flex flex-col gap-3 max-md:-mx-4 max-md:overflow-x-auto max-md:border-b max-md:px-4 max-md:pb-2 max-md:[scrollbar-width:none] md:sticky md:top-6"
    >
      {groups.map((g, n) => (
        <div key={g.label ?? n} className={cn("flex flex-col gap-0.5 max-md:flex-row", n > 0 && "border-t pt-3")}>
          {g.label && <h2 className="px-2 pb-1 text-xs font-semibold text-muted-foreground">{g.label}</h2>}
          {g.items.map((i) => {
            const here = i.key === current
            return (
              <Link
                key={i.key}
                to={i.to}
                aria-current={here ? "page" : undefined}
                className={cn(
                  "relative flex h-8 shrink-0 items-center rounded-md px-2 text-sm whitespace-nowrap outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                  here && "bg-muted font-semibold"
                )}
              >
                {here && (
                  <span
                    aria-hidden
                    className="absolute bg-primary max-md:inset-x-2 max-md:-bottom-2 max-md:h-0.5 md:inset-y-1.5 md:-start-2 md:w-1 md:rounded-full"
                  />
                )}
                {i.label}
              </Link>
            )
          })}
        </div>
      ))}
    </nav>
  )
}
