import { useLingui } from "@lingui/react/macro"
import { ChevronLeftIcon, EllipsisIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { lazy } from "@/lib/lazy"

const BarMenuItems = lazy(() => import("@/components/BarMenuItems").then((m) => ({ default: m.BarMenuItems })))

export type BarMenuItem = { label: React.ReactNode; onSelect: () => void; danger?: boolean }

export type Crumb = { label: React.ReactNode; to: string }

export function PageBar({
  parent,
  trail,
  name,
  badges,
  actions,
  menu,
}: {
  parent?: Crumb
  trail?: Crumb[]
  name: React.ReactNode
  badges?: React.ReactNode
  actions?: React.ReactNode
  menu?: BarMenuItem[]
}) {
  const { t } = useLingui()
  const up = trail?.at(-1)
  return (
    <div className="sticky top-0 z-20 flex min-h-[52px] shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b bg-ground px-4 py-1 sm:px-6 xl:px-8">
      <nav aria-label={t`Breadcrumb`} className="flex min-w-0 flex-1 items-center gap-2">
        {up && (
          <Link
            to={up.to}
            aria-label={t`Back`}
            className="-ms-2 grid size-10 shrink-0 place-items-center rounded-sm text-muted-foreground hover:text-foreground md:hidden"
          >
            <ChevronLeftIcon className="size-5 rtl:rotate-180" />
          </Link>
        )}
        {trail?.map((c, n) => (
          <span key={n} className="flex shrink-0 items-center gap-2 max-md:hidden">
            <Link to={c.to} className="text-sm text-muted-foreground hover:text-foreground">
              {c.label}
            </Link>
            <span aria-hidden className="text-muted-foreground">
              /
            </span>
          </span>
        ))}
        {parent && (
          <>
            <Link to={parent.to} className="shrink-0 text-sm text-muted-foreground hover:text-foreground">
              {parent.label}
            </Link>
            <span aria-hidden className="text-muted-foreground">
              /
            </span>
          </>
        )}
        <span aria-current="page" className="min-w-0 truncate text-sm font-semibold" dir="auto">
          {name}
        </span>
        {badges && <div className="flex shrink-0 items-center gap-1.5">{badges}</div>}
      </nav>
      <div className="flex items-center gap-2 empty:hidden">
        {actions}
        {!!menu?.length && (
          <MenuButton
            align="end"
            button={
              <Button variant="outline" size="icon" className="max-md:size-10" aria-label={t`More actions`}>
                <EllipsisIcon />
              </Button>
            }
          >
            <BarMenuItems items={menu} />
          </MenuButton>
        )}
      </div>
    </div>
  )
}
