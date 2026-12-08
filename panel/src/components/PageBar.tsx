import { useLingui } from "@lingui/react/macro"
import { EllipsisIcon } from "lucide-react"
import { Link } from "react-router"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"

export type BarMenuItem = { label: React.ReactNode; onSelect: () => void; danger?: boolean }

export function PageBar({
  parent,
  name,
  badges,
  actions,
  menu,
}: {
  parent?: { label: React.ReactNode; to: string }
  name: React.ReactNode
  badges?: React.ReactNode
  actions?: React.ReactNode
  menu?: BarMenuItem[]
}) {
  const { t } = useLingui()
  return (
    <div className="sticky top-0 z-20 flex h-[52px] shrink-0 items-center gap-4 border-b bg-background px-4 sm:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-2">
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
        <span className="min-w-0 truncate text-sm font-semibold" dir="auto">
          {name}
        </span>
        {badges && <div className="flex shrink-0 items-center gap-1.5">{badges}</div>}
      </div>
      <div className="flex items-center gap-2 empty:hidden">
        {actions}
        {!!menu?.length && (
          <MenuButton
            align="end"
            button={
              <Button variant="outline" size="icon" className="max-sm:size-10" aria-label={t`More actions`}>
                <EllipsisIcon />
              </Button>
            }
          >
            {menu.map((item, n) => (
              <DropdownMenuItem key={n} variant={item.danger ? "destructive" : "default"} onClick={item.onSelect}>
                {item.label}
              </DropdownMenuItem>
            ))}
          </MenuButton>
        )}
      </div>
    </div>
  )
}
