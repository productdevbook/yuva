import { useLingui } from "@lingui/react/macro"
import { ChevronDownIcon } from "lucide-react"
import { createContext, useContext, useState } from "react"
import { Link, type To } from "react-router"

import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { useMediaQuery } from "@/hooks/use-media-query"
import { useResetState } from "@/hooks/use-reset-state"
import { cn } from "@/lib/utils"

type Look = "plain" | "ruled"

const LookContext = createContext<Look>("plain")

const ruledPanel = {
  docked:
    "hidden basis-details grow-0 panes:flex border-s bg-surface data-open:fixed data-open:top-15 data-open:bottom-10 data-open:end-4 data-open:z-30 data-open:flex data-open:w-75 data-open:rounded-panel data-open:border data-open:border-line data-open:shadow-menu phone:data-open:inset-x-0 phone:data-open:top-auto phone:data-open:bottom-14 phone:data-open:h-3/4 phone:data-open:w-auto phone:data-open:rounded-none phone:data-open:rounded-t-panel phone:data-open:border-x-0 phone:data-open:border-b-0",
}

export function PropertiesPanel({
  label,
  look = "plain",
  open,
  docked = true,
  className,
  children,
}: {
  label?: string
  look?: Look
  open?: boolean
  docked?: boolean
  className?: string
  children: React.ReactNode
}) {
  const { t } = useLingui()
  return (
    <LookContext.Provider value={look}>
      <aside
        aria-label={label ?? t`Details`}
        className={cn(
          look === "ruled"
            ? cn(
                "min-h-0 shrink-0 flex-col overflow-y-auto border-hairline",
                docked ? ruledPanel.docked : "flex w-details border-s phone:w-full phone:border-s-0"
              )
            : "flex w-panel shrink-0 flex-col gap-1 overflow-y-auto border-s border-hairline px-3 pt-3 pb-page phone:w-full phone:border-s-0 phone:border-t phone:px-3",
          className
        )}
        data-open={open || undefined}
        data-testid="properties-panel"
      >
        {children}
      </aside>
    </LookContext.Provider>
  )
}

export function PropertyHead({
  title,
  action,
  testId,
}: {
  title: React.ReactNode
  action?: React.ReactNode
  testId?: string
}) {
  return (
    <div
      className="flex h-8.5 shrink-0 items-center gap-2 border-b border-hairline bg-raise px-3.5 text-caption font-medium text-faint"
      data-testid={testId}
    >
      <span className="min-w-0 grow truncate">{title}</span>
      {action}
    </div>
  )
}

export function PropertyFold({
  title,
  summary,
  open,
  onOpenChange,
  testId,
  children,
}: {
  title: React.ReactNode
  summary?: React.ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
  testId?: string
  children: React.ReactNode
}) {
  return (
    <Collapsible open={open} onOpenChange={onOpenChange} className="flex flex-col" data-testid={testId}>
      <CollapsibleTrigger
        className="flex h-8.5 shrink-0 items-center gap-2 border-b border-hairline bg-raise px-3.5 text-start text-caption font-medium text-faint outline-none hover:text-fg2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        data-testid={testId ? `${testId}-toggle` : undefined}
      >
        <ChevronDownIcon
          aria-hidden
          className={cn("size-3 shrink-0 transition-transform duration-120", !open && "-rotate-90 rtl:rotate-90")}
        />
        <span className="shrink-0">{title}</span>
        {summary !== undefined && <span className="ms-auto min-w-0 truncate font-normal text-faint">{summary}</span>}
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col">{children}</CollapsibleContent>
    </Collapsible>
  )
}

export function PropertyBody({ title, children }: { title?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 border-b border-hairline px-3.5 py-2.5 text-small">
      {title && <div className="text-caption text-faint">{title}</div>}
      {children}
    </div>
  )
}

export function PropertyGroup({
  title,
  action,
  testId,
  children,
}: {
  title: React.ReactNode
  action?: React.ReactNode
  testId?: string
  children: React.ReactNode
}) {
  return (
    <section className="flex flex-col" data-testid={testId}>
      <PropertyHead title={title} action={action} />
      {children}
    </section>
  )
}

export function PropertySection({
  title,
  defaultOpen = true,
  action,
  testId,
  children,
}: {
  title: string
  defaultOpen?: boolean
  action?: React.ReactNode
  testId?: string
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="flex flex-col pb-2" data-testid={testId}>
      <div className="flex h-7 items-center gap-1">
        <CollapsibleTrigger
          render={
            <Button
              variant="ghost"
              size="xs"
              className="group/fold -ms-1 min-w-0 flex-1 justify-start gap-1 px-1 text-caption hover:bg-transparent hover:text-foreground"
            />
          }
        >
          <span className="truncate">{title}</span>
          <ChevronDownIcon
            aria-hidden
            className={cn(
              "size-3 opacity-0 transition-all duration-120 group-hover/fold:opacity-100 group-focus-visible/fold:opacity-100",
              !open && "-rotate-90 opacity-100 rtl:rotate-90"
            )}
          />
        </CollapsibleTrigger>
        {action}
      </div>
      <CollapsibleContent className="flex flex-col">{children}</CollapsibleContent>
    </Collapsible>
  )
}

const TONES = { ok: "text-ok", warn: "text-warn", bad: "text-bad" }

export function PropertyRow({
  label,
  icon,
  value,
  onClick,
  to,
  tone,
  title,
  testId,
  children,
}: {
  label: React.ReactNode
  icon?: React.ReactNode
  value?: React.ReactNode
  onClick?: () => void
  to?: To
  tone?: keyof typeof TONES
  title?: string
  testId?: string
  children?: React.ReactNode
}) {
  const { t } = useLingui()
  const look = useContext(LookContext)
  const none = value === undefined || value === null || value === ""
  const text = cn("min-w-0 truncate", tone && TONES[tone], none && "text-faint")
  const shown = none ? t`None` : value
  if (look === "ruled")
    return (
      <div
        className="flex min-h-9 shrink-0 items-center gap-2.5 border-b border-hairline px-3.5 text-small"
        data-testid={testId}
      >
        <span className="w-prop-label shrink-0 py-2 leading-tight wrap-break-word hyphens-auto text-faint">
          {label}
        </span>
        <div className="flex min-w-0 flex-1 items-center gap-1.5" title={title}>
          {children ??
            (onClick || to !== undefined ? (
              <Button
                variant="plain"
                size="bar"
                onClick={onClick}
                render={to !== undefined ? <Link to={to} /> : undefined}
                className="-ms-2 max-w-full min-w-0 justify-start px-2 text-small text-fg2"
              >
                {icon}
                <span className={text}>{shown}</span>
              </Button>
            ) : (
              <>
                {icon}
                <span className={text}>{shown}</span>
              </>
            ))}
        </div>
      </div>
    )
  return (
    <div className="flex min-h-8 items-center gap-2" data-testid={testId}>
      <span className="w-label shrink-0 py-1.5 leading-tight wrap-break-word hyphens-auto text-caption text-muted-foreground">
        {label}
      </span>
      <div className="flex min-w-0 flex-1 items-center" title={title}>
        {children ??
          (onClick || to !== undefined ? (
            <Button
              variant="ghost"
              size="bar"
              onClick={onClick}
              render={to !== undefined ? <Link to={to} /> : undefined}
              className="-ms-2 max-w-full min-w-0 justify-start px-2 font-normal text-foreground"
            >
              {icon}
              <span className={text}>{shown}</span>
            </Button>
          ) : (
            <span className="flex min-w-0 items-center gap-1.5 text-small">
              {icon}
              <span className={text}>{shown}</span>
            </span>
          ))}
      </div>
    </div>
  )
}

export function PropertyItem({
  lead,
  trail,
  to,
  testId,
  children,
}: {
  lead?: React.ReactNode
  trail?: React.ReactNode
  to?: To
  testId?: string
  children: React.ReactNode
}) {
  const cls =
    "flex min-h-9 shrink-0 items-center gap-2.5 border-b border-hairline px-3.5 text-small text-fg2 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
  const inner = (
    <>
      {lead && <span className="flex min-w-2.5 shrink-0 items-center">{lead}</span>}
      <span className="min-w-0 grow truncate">{children}</span>
      {trail && <span className="shrink-0 text-caption text-faint">{trail}</span>}
    </>
  )
  return to !== undefined ? (
    <Link to={to} className={cn(cls, "hover:bg-row-hover")} data-testid={testId}>
      {inner}
    </Link>
  ) : (
    <div className={cls} data-testid={testId}>
      {inner}
    </div>
  )
}

export function PropertyNote({ children }: { children: React.ReactNode }) {
  return <div className="px-3.5 py-2.5 text-small text-faint">{children}</div>
}

export function useDetailsPanel(
  reset?: unknown,
  kept?: readonly [boolean, (open: boolean) => void],
  from: "wide" | "panes" = "wide"
) {
  const wide = useMediaQuery(from === "wide" ? "(min-width: 1360px)" : "(min-width: 1180px)")
  const local = useState(true)
  const [stored, setStored] = kept ?? local
  const [sheetOpen, setSheetOpen] = useResetState(false, reset)
  return { wide, open: wide ? stored : sheetOpen, set: wide ? setStored : setSheetOpen }
}
