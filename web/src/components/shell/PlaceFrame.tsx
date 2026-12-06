import { useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, ListFilterIcon } from "lucide-react"
import { useState } from "react"
import { Link, type To } from "react-router"

import { OverflowTabs } from "@/components/common/OverflowTabs"
import { FilterChips, type ActiveFilter } from "@/components/shell/FilterChips"
import { PageHeader, type Crumb, type PrimaryAction } from "@/components/shell/PageHeader"
import { ShortcutTip } from "@/components/shell/ShortcutTip"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { cn } from "@/lib/utils"

type View = {
  key: string
  label: string
  to?: To
  onSelect?: () => void
  count?: number
  title?: string
  testId?: string
}

export type Views = { label: string; items: View[]; current: string }

const FILTER_KEY = "F"

const partClass =
  "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-small whitespace-nowrap text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-popup-open:bg-muted data-popup-open:text-foreground aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:text-foreground"

function PartsMenu({ parts }: { parts: Views }) {
  const { i18n } = useLingui()
  const fmt = new Intl.NumberFormat(i18n.locale)
  const current = parts.items.find((v) => v.key === parts.current)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="line" size="bar" className="max-w-52 shrink-0" />}
        aria-label={current ? `${parts.label}: ${current.label}` : parts.label}
        data-testid="place-parts"
      >
        <span className="truncate">{current?.label ?? parts.label}</span>
        <ChevronDownIcon aria-hidden className="size-3 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-52">
        {parts.items.map((v) => (
          <DropdownMenuItem
            key={v.key}
            render={v.to === undefined ? undefined : <Link to={v.to} />}
            onClick={v.onSelect}
            title={v.title}
            aria-current={v.key === parts.current ? "page" : undefined}
            className="justify-between aria-[current=page]:font-medium"
            data-testid={v.testId}
          >
            <span className="truncate">{v.label}</span>
            {v.count !== undefined && (
              <span className="text-caption font-normal text-faint tabular-nums">{fmt.format(v.count)}</span>
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function FilterMenu({ states, active, children }: { states?: Views; active: number; children?: React.ReactNode }) {
  const { t, i18n } = useLingui()
  const [open, setOpen] = useState(false)
  useHotkeys({ [FILTER_KEY]: () => setOpen(true) })
  const fmt = new Intl.NumberFormat(i18n.locale)
  const current = states?.items.find((v) => v.key === states.current)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <ShortcutTip label={t`Filter`} shortcut={FILTER_KEY}>
        <PopoverTrigger
          render={<Button variant="line" size="bar" className="max-w-52 shrink-0" />}
          data-testid="filter-button"
        >
          <ListFilterIcon aria-hidden className="text-muted-foreground" />
          <span className="truncate">{current?.label ?? t`Filter`}</span>
          {active > 0 && <span className="text-caption text-muted-foreground tabular-nums">{fmt.format(active)}</span>}
          <ChevronDownIcon aria-hidden className="size-3 text-muted-foreground" />
        </PopoverTrigger>
      </ShortcutTip>
      <PopoverContent align="start" className="w-80 gap-2 p-1.5" data-testid="filter-menu">
        {states && (
          <nav aria-label={states.label} className="flex flex-col gap-px">
            {states.items.map((v) => (
              <Button
                key={v.key}
                variant="ghost"
                size="bar"
                render={v.to === undefined ? undefined : <Link to={v.to} />}
                title={v.title}
                onClick={() => {
                  setOpen(false)
                  v.onSelect?.()
                }}
                aria-current={v.key === states.current ? "page" : undefined}
                className="justify-start gap-2 px-2 font-normal text-fg2 aria-[current=page]:font-medium aria-[current=page]:text-foreground"
                data-testid={v.testId}
              >
                <span className="min-w-0 flex-1 truncate text-start">{v.label}</span>
                {v.count !== undefined && (
                  <span className="text-caption font-normal text-faint tabular-nums">{fmt.format(v.count)}</span>
                )}
              </Button>
            ))}
          </nav>
        )}
        {children && (
          <div className={cn("flex flex-col gap-2.5 p-1.5", states && "border-t border-hairline pt-2.5")}>
            {children}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

export function PlaceFrame({
  title,
  crumbs,
  product,
  primary,
  parts,
  tabs,
  states,
  search,
  filter,
  tools,
  actions,
  chips = [],
  onClearChips,
  width = "list",
  scrollRef,
  footer,
  testId,
  headTestId,
  children,
}: {
  title?: string
  crumbs?: Crumb[]
  product?: React.ReactNode
  primary?: PrimaryAction
  parts?: Views
  tabs?: boolean
  states?: Views
  search?: React.ReactNode
  filter?: React.ReactNode
  tools?: React.ReactNode
  actions?: React.ReactNode
  chips?: ActiveFilter[]
  onClearChips?: () => void
  width?: "list" | "full" | "panes"
  scrollRef?: React.Ref<HTMLDivElement>
  footer?: React.ReactNode
  testId?: string
  headTestId?: string
  children: React.ReactNode
}) {
  const bar = !!(parts?.items.length || states || search || filter || tools || actions)
  const column = "mx-auto flex w-full min-w-0 max-w-place flex-col"
  const tops = (
    <>
      {bar && (
        <div
          className="flex min-h-12 items-center gap-2 px-4 py-2 not-has-[a,button,input,select]:hidden phone:flex-wrap phone:px-3"
          data-testid="place-bar"
        >
          {parts && !tabs && <PartsMenu parts={parts} />}
          {parts && tabs && (
            <OverflowTabs
              items={parts.items}
              current={parts.current}
              label={parts.label}
              tabClass={partClass}
              gap="gap-1"
              testId="place-parts"
              moreTestId="place-parts-more"
              className="-ms-2 me-0 min-w-0 flex-1 px-0 phone:basis-full"
            />
          )}
          {search}
          {(states || filter) && (
            <FilterMenu states={states} active={chips.length}>
              {filter}
            </FilterMenu>
          )}
          {tools}
          {actions && <div className="ms-auto flex shrink-0 items-center gap-1.5">{actions}</div>}
        </div>
      )}
      <FilterChips filters={chips} onClear={onClearChips} />
    </>
  )
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid={testId}>
      <PageHeader title={title} crumbs={crumbs} product={product} primary={primary} testId={headTestId} />
      {width === "list" ? (
        <div
          ref={scrollRef}
          className="pb-page-end flex min-h-0 min-w-0 flex-1 scroll-pt-14 flex-col overflow-x-hidden overflow-y-auto"
          data-testid="list"
        >
          <div className="sticky top-0 z-10 shrink-0 bg-background">
            <div className={column}>{tops}</div>
          </div>
          <div className={cn(column, "flex-1")}>{children}</div>
        </div>
      ) : (
        <>
          <div className="shrink-0 border-b border-hairline not-has-[a,button,input,select]:hidden">{tops}</div>
          <div
            ref={scrollRef}
            className={cn(
              "flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto",
              width === "full" && "pb-page-end"
            )}
            data-testid="list"
          >
            {children}
          </div>
        </>
      )}
      {footer}
    </div>
  )
}

export function PlaceBody({ children }: { children: React.ReactNode }) {
  return <div className="@container flex min-w-0 flex-col gap-4 px-4 pt-2 phone:px-3">{children}</div>
}
