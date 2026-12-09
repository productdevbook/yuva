import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowLeftIcon, ChevronDownIcon } from "lucide-react"
import { Link, useNavigate } from "react-router"

import { MenuButton } from "@/components/MenuButton"
import { ProductMark } from "@/components/ProductMark"
import { SideNav, type SideNavItem } from "@/components/SideNav"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import type { Inbox } from "@/lib/api"

export function ProductNav({ inbox, items, current }: { inbox: Inbox; items: SideNavItem[]; current: string }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const here = items.find((i) => i.key === current)
  const name = inbox.name
  return (
    <>
      <div className="md:hidden">
        <MenuButton
          align="start"
          className="w-(--anchor-width)"
          button={
            <Button variant="outline" className="h-10 w-full justify-between" aria-label={t`Sections of ${name}`}>
              <span className="flex min-w-0 items-center gap-2">
                <ProductMark inbox={inbox} size="sm" />
                <span className="truncate">{name}</span>
                <span aria-hidden className="text-muted-foreground">
                  /
                </span>
                <span className="truncate font-medium">{here?.label}</span>
              </span>
              <ChevronDownIcon />
            </Button>
          }
        >
          {items.map((i) => (
            <DropdownMenuItem key={i.key} className="min-h-10" onClick={() => void navigate(i.to)}>
              {i.icon}
              {i.label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem className="min-h-10" onClick={() => void navigate("/settings/products")}>
            <ArrowLeftIcon className="rtl:rotate-180" />
            <Trans>Workspace settings</Trans>
          </DropdownMenuItem>
        </MenuButton>
      </div>
      <div className="flex flex-col gap-2 max-md:hidden md:sticky md:top-6">
        <div className="flex min-w-0 items-center gap-2 px-2 pb-1">
          <ProductMark inbox={inbox} size="sm" />
          <span className="truncate text-sm font-medium" dir="auto">
            {name}
          </span>
          <span className="shrink-0 text-xs text-muted-foreground">
            <Trans>product settings</Trans>
          </span>
        </div>
        <SideNav label={t`Sections of ${name}`} current={current} sticky={false} groups={[{ items }]} />
        <Link
          to="/settings/products"
          className="mt-1 flex h-8 items-center gap-2 border-t px-2 pt-3 text-sm text-muted-foreground hover:text-foreground [&_svg]:size-4"
        >
          <ArrowLeftIcon className="rtl:rotate-180" />
          <Trans>Workspace settings</Trans>
        </Link>
      </div>
    </>
  )
}
