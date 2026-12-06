import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, EllipsisIcon, XIcon } from "lucide-react"
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ui/button-group"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Selection } from "@/hooks/use-selection"
import { cn } from "@/lib/utils"

const paneFrame = {
  float:
    "absolute inset-x-2.5 bottom-2.5 z-10 flex items-center gap-1 rounded-panel border border-line bg-popover py-1.5 ps-3 pe-1.5 text-small shadow-pop",
  dock: "flex min-h-14.5 min-w-0 shrink-0 flex-wrap items-center gap-1.5 border-t border-hairline bg-background px-4 py-3 text-small",
  sticky:
    "sticky bottom-0 z-10 flex min-h-14.5 min-w-0 shrink-0 flex-wrap items-center gap-1.5 border-t border-hairline bg-background px-4 py-3 text-small",
}

function PaneBar({
  role = "toolbar",
  label,
  dock,
  sticky,
  className,
  testId,
  children,
}: {
  role?: "toolbar" | "status"
  label?: string
  dock?: boolean
  sticky?: boolean
  className?: string
  testId?: string
  children: React.ReactNode
}) {
  return (
    <div
      role={role}
      aria-label={label}
      className={cn(paneFrame[sticky ? "sticky" : dock ? "dock" : "float"], className)}
      data-testid={testId}
    >
      {children}
    </div>
  )
}

type BulkItem = {
  key: string
  label: React.ReactNode
  detail?: React.ReactNode
  checked?: boolean
  onClick: () => void
}

export type BulkAction = {
  key: string
  label: React.ReactNode
  name?: string
  icon?: React.ReactNode
  iconOnly?: boolean
  bad?: boolean
  disabled?: boolean
  title?: string
  shortcut?: string
  testId?: string
  onClick?: () => void
  items?: BulkItem[]
  heading?: React.ReactNode
  empty?: React.ReactNode
  menu?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

const GAP = 6
const MORE = 28
const RING = 2

function ItemList({ action }: { action: BulkAction }) {
  const items = action.items ?? []
  return (
    <>
      {items.length === 0 && action.empty && (
        <p className="px-2.5 py-1.5 text-body text-muted-foreground">{action.empty}</p>
      )}
      <DropdownMenuGroup>
        {action.heading && <DropdownMenuLabel>{action.heading}</DropdownMenuLabel>}
        {items.map((it) =>
          it.checked === undefined ? (
            <DropdownMenuItem key={it.key} onClick={it.onClick}>
              <span className="flex-1">{it.label}</span>
              {it.detail && <span className="text-caption text-faint">{it.detail}</span>}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuCheckboxItem key={it.key} checked={it.checked} onCheckedChange={it.onClick}>
              {it.label}
            </DropdownMenuCheckboxItem>
          )
        )}
      </DropdownMenuGroup>
    </>
  )
}

function ButtonFace({ action }: { action: BulkAction }) {
  return (
    <>
      {action.icon}
      {!action.iconOnly && action.label}
      {action.items && <ChevronDownIcon aria-hidden className="text-muted-foreground" />}
    </>
  )
}

function ActionButton({ action, side }: { action: BulkAction; side: "top" | "bottom" }) {
  const variant = action.bad ? "line-bad" : "line"
  const size = action.iconOnly ? "icon-bar" : "bar"
  if (action.items)
    return (
      <DropdownMenu open={action.open} onOpenChange={action.onOpenChange}>
        <DropdownMenuTrigger
          render={<Button variant={variant} size={size} disabled={action.disabled} className="shrink-0" />}
          aria-label={action.iconOnly ? action.name : undefined}
          title={action.title}
          data-testid={action.testId}
        >
          <ButtonFace action={action} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side={side} className="max-h-vh-70 min-w-56 overflow-y-auto">
          <ItemList action={action} />
        </DropdownMenuContent>
      </DropdownMenu>
    )
  return (
    <Button
      variant={variant}
      size={size}
      disabled={action.disabled}
      onClick={action.onClick}
      aria-label={action.iconOnly ? action.name : undefined}
      title={action.title}
      className="shrink-0"
      data-testid={action.testId}
    >
      <ButtonFace action={action} />
    </Button>
  )
}

function MoreMenu({
  actions,
  side,
  disabled,
  testId = "more-selected",
}: {
  actions: BulkAction[]
  side: "top" | "bottom"
  disabled?: boolean
  testId?: string
}) {
  const { t } = useLingui()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="line" size="icon-bar" disabled={disabled} className="shrink-0" />}
        aria-label={t`More`}
        title={t`More`}
        data-testid={testId}
      >
        <EllipsisIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side={side} className="min-w-52">
        {actions.map((a, i) => {
          const rule = a.bad && i > 0 && !actions[i - 1].bad
          return (
            <Fragment key={a.key}>
              {rule && <DropdownMenuSeparator />}
              {a.items ? (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger disabled={a.disabled} data-testid={a.testId}>
                    {a.icon}
                    <span className="flex-1">{a.name ?? a.label}</span>
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="max-h-vh-70 min-w-56 overflow-y-auto">
                    <ItemList action={a} />
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              ) : (
                <DropdownMenuItem
                  variant={a.bad ? "destructive" : undefined}
                  disabled={a.disabled}
                  onClick={a.onClick}
                  data-testid={a.testId}
                >
                  {a.icon}
                  {a.name ?? a.label}
                  {a.shortcut && <DropdownMenuShortcut>{a.shortcut}</DropdownMenuShortcut>}
                </DropdownMenuItem>
              )}
            </Fragment>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function useFit(slot: React.RefObject<HTMLElement | null>, probe: React.RefObject<HTMLElement | null>, more: boolean) {
  const [fit, setFit] = useState(Infinity)
  useLayoutEffect(() => {
    const box = slot.current
    const row = probe.current
    if (!box || !row) return
    const measure = () => {
      const widths = [...row.children].map((c) => (c as HTMLElement).offsetWidth)
      const room = box.clientWidth - RING * 2
      const total = widths.reduce((sum, w, i) => sum + w + (i > 0 ? GAP : 0), 0)
      if (!more && total <= room) return setFit(widths.length)
      const limit = room - MORE - GAP
      let used = 0
      let n = 0
      for (const w of widths) {
        const next = used + (n > 0 ? GAP : 0) + w
        if (next > limit) break
        used = next
        n++
      }
      setFit(n)
    }
    measure()
    if (typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    ro.observe(row)
    return () => ro.disconnect()
  }, [slot, probe, more])
  return fit
}

function PaneActions({
  actions,
  side,
  align = "end",
  moreTestId,
}: {
  actions: BulkAction[]
  side: "top" | "bottom"
  align?: "start" | "end"
  moreTestId?: string
}) {
  const slot = useRef<HTMLDivElement>(null)
  const probe = useRef<HTMLDivElement>(null)
  const inline = actions.filter((a) => !a.menu)
  const menuOnly = actions.filter((a) => a.menu)
  const fit = useFit(slot, probe, menuOnly.length > 0)
  const shown = inline.slice(0, fit)
  const rest = [...inline.slice(fit), ...menuOnly]
  return (
    <div
      ref={slot}
      className={cn(
        "relative -m-0.5 flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden p-0.5",
        align === "end" && "justify-end"
      )}
    >
      <div
        ref={probe}
        aria-hidden
        inert
        className="pointer-events-none invisible absolute start-0 top-0 flex items-center gap-1.5"
      >
        {inline.map((a) => (
          <Button key={a.key} variant="line" size={a.iconOnly ? "icon-bar" : "bar"} tabIndex={-1} className="shrink-0">
            <ButtonFace action={a} />
          </Button>
        ))}
      </div>
      {shown.map((a) => (
        <ActionButton key={a.key} action={a} side={side} />
      ))}
      {rest.length > 0 && <MoreMenu actions={rest} side={side} testId={moreTestId} />}
    </div>
  )
}

export function BulkBar({
  selection,
  busy,
  placement = "float",
  actions,
}: {
  selection: Selection
  busy?: boolean
  placement?: "float" | "pane" | "dock" | "sticky"
  actions: BulkAction[]
}) {
  const { t, i18n } = useLingui()
  const picked = new Intl.NumberFormat(i18n.locale).format(selection.count)
  const active = selection.count > 0
  useHotkeys({ Escape: selection.stop }, active)
  useEffect(() => {
    if (!active || placement !== "float") return
    const root = document.documentElement
    root.dataset.bulk = ""
    return () => {
      delete root.dataset.bulk
    }
  }, [active, placement])
  if (selection.count === 0) return null
  const clear = (
    <Button
      variant="ghost"
      size="icon-bar"
      onClick={selection.stop}
      aria-label={t`Clear selection`}
      title={t`Clear selection`}
      className="shrink-0"
      data-testid="bulk-bar-clear"
    >
      <XIcon aria-hidden />
    </Button>
  )
  if (placement !== "float")
    return (
      <PaneBar
        label={t`Selection`}
        dock={placement === "dock"}
        sticky={placement === "sticky"}
        className="flex-nowrap"
        testId="bulk-bar"
      >
        <span className="shrink-0 font-medium whitespace-nowrap tabular-nums" data-testid="bulk-bar-count">
          {t`${picked} selected`}
        </span>
        <Button
          variant="ghost"
          size="bar"
          onClick={selection.toggleAll}
          className="shrink-0"
          data-testid="bulk-bar-all"
        >
          {selection.all ? <Trans>Deselect all</Trans> : <Trans>Select all</Trans>}
        </Button>
        <PaneActions actions={actions} side="top" />
        {clear}
      </PaneBar>
    )
  const inline = actions.filter((a) => !a.menu)
  const menuOnly = actions.filter((a) => a.menu)
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-3 phone:bottom-above-tabs">
      <div
        role="toolbar"
        aria-label={t`Selection`}
        aria-busy={busy}
        className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-lg phone:flex-wrap phone:justify-center phone:overflow-visible border border-hairline bg-popover p-1 text-small shadow-lg"
        data-testid="bulk-bar"
      >
        <span className="shrink-0 px-2 text-muted-foreground tabular-nums" data-testid="bulk-bar-count">
          {t`${picked} selected`}
        </span>
        <Button
          variant="ghost"
          size="bar"
          onClick={selection.toggleAll}
          className="shrink-0"
          data-testid="bulk-bar-all"
        >
          {selection.all ? <Trans>Deselect all</Trans> : <Trans>Select all</Trans>}
        </Button>
        <ButtonGroup className="shrink-0 phone:flex-wrap phone:justify-center phone:shrink">
          {inline.map((a) => (
            <ActionButton key={a.key} action={a} side="top" />
          ))}
          {menuOnly.length > 0 && <MoreMenu actions={menuOnly} side="top" />}
        </ButtonGroup>
        {clear}
      </div>
    </div>
  )
}
