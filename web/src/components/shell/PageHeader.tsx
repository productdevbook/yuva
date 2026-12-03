import { useLingui } from "@lingui/react/macro"
import { ArrowLeftIcon, ChevronRightIcon, PanelRightIcon, PlusIcon, type LucideIcon } from "lucide-react"
import { Fragment } from "react"
import { Link, type To } from "react-router"

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/common/Kbd"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { usePhoneBackTarget } from "@/components/shell/PhoneBackBar"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { cn } from "@/lib/utils"

export type Crumb = { label: React.ReactNode; to?: To; testId?: string }

type HeaderBack = {
  label: string
  to?: To
  state?: unknown
  onClick?: () => void
  standalone?: boolean
  testId?: string
}

export type PrimaryAction = {
  label: string
  icon?: LucideIcon
  to?: To
  onClick?: () => void
  shortcut?: string
  testId?: string
}

export function ShortcutTip({
  label,
  shortcut,
  children,
}: {
  label: string
  shortcut?: string
  children: React.ReactElement
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent>
        {label}
        {shortcut && <Kbd look="on-ink">{shortcut}</Kbd>}
      </TooltipContent>
    </Tooltip>
  )
}

function Primary({ action, compact }: { action: PrimaryAction; compact?: boolean }) {
  const Icon = action.icon ?? PlusIcon
  const link = action.to !== undefined ? <Link to={action.to} /> : undefined
  useHotkeys(action.shortcut ? { [action.shortcut]: () => action.onClick?.() } : {}, !!action.onClick)
  if (compact)
    return (
      <ShortcutTip label={action.label} shortcut={action.shortcut}>
        <Button
          variant="ink"
          size="icon-bar"
          render={link}
          onClick={action.onClick}
          aria-label={action.label}
          data-testid={action.testId}
        >
          <Icon aria-hidden />
        </Button>
      </ShortcutTip>
    )
  return (
    <>
      <ShortcutTip label={action.label} shortcut={action.shortcut}>
        <Button
          variant="ink"
          size="action"
          render={link}
          onClick={action.onClick}
          className="phone:hidden"
          data-testid={action.testId}
        >
          <Icon aria-hidden />
          {action.label}
        </Button>
      </ShortcutTip>
      <Button
        variant="ink"
        size="icon-sm"
        render={link}
        onClick={action.onClick}
        aria-label={action.label}
        className="hidden rounded-md phone:inline-flex"
        data-testid={action.testId ? `${action.testId}-phone` : undefined}
      >
        <PlusIcon aria-hidden />
      </Button>
    </>
  )
}

function DetailsToggle({
  open,
  onToggle,
  shortcut,
  testId = "details-toggle",
}: {
  open: boolean
  onToggle: () => void
  shortcut?: string
  testId?: string
}) {
  const { t } = useLingui()
  const label = open ? t`Hide details` : t`Show details`
  useHotkeys(shortcut ? { [shortcut]: onToggle } : {})
  return (
    <ShortcutTip label={label} shortcut={shortcut}>
      <Button
        variant="ghost"
        size="icon-bar"
        onClick={onToggle}
        aria-pressed={open}
        aria-label={label}
        className="aria-pressed:bg-muted aria-pressed:text-foreground"
        data-testid={testId}
      >
        <PanelRightIcon aria-hidden />
      </Button>
    </ShortcutTip>
  )
}

function ProductSlot({ product }: { product?: React.ReactNode }) {
  if (!product) return null
  return (
    <>
      <span className="peer/product flex shrink-0 items-center empty:hidden">{product}</span>
      <ChevronRightIcon
        aria-hidden
        className="size-3.5 shrink-0 text-faint peer-empty/product:hidden rtl:-scale-x-100"
      />
    </>
  )
}

export function Crumbs({ crumbs, lead }: { crumbs: Crumb[]; lead?: React.ReactNode }) {
  const { t } = useLingui()
  return (
    <Breadcrumb aria-label={t`Breadcrumb`} className="min-w-0">
      <BreadcrumbList className="flex-nowrap gap-1 text-small font-medium sm:gap-1">
        {lead && (
          <>
            <BreadcrumbItem className="peer/lead shrink-0 empty:hidden">{lead}</BreadcrumbItem>
            <BreadcrumbSeparator className="text-faint peer-empty/lead:hidden rtl:-scale-x-100" />
          </>
        )}
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1
          return (
            <Fragment key={i}>
              {i > 0 && <BreadcrumbSeparator className="text-muted-foreground rtl:-scale-x-100" />}
              <BreadcrumbItem className={cn("min-w-0", !last && "shrink-2")}>
                {last || c.to === undefined ? (
                  <BreadcrumbPage
                    className={cn("truncate font-medium", last ? "text-foreground" : "text-muted-foreground")}
                    data-testid={c.testId}
                  >
                    {c.label}
                  </BreadcrumbPage>
                ) : (
                  <BreadcrumbLink
                    render={<Link to={c.to} />}
                    className="truncate text-muted-foreground"
                    data-testid={c.testId}
                  >
                    {c.label}
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          )
        })}
      </BreadcrumbList>
    </Breadcrumb>
  )
}

export function BackButton({ back }: { back: HeaderBack }) {
  usePhoneBackTarget(back.standalone ? undefined : { label: back.label, to: back.to, onClick: back.onClick })
  return (
    <ShortcutTip label={back.label} shortcut="Esc">
      <Button
        variant="ghost"
        size="icon-bar"
        render={back.to !== undefined ? <Link to={back.to} state={back.state} onClick={back.onClick} /> : undefined}
        onClick={back.to === undefined ? back.onClick : undefined}
        aria-label={back.label}
        className={cn("-ms-1.5 shrink-0 text-muted-foreground", !back.standalone && "max-md:hidden")}
        data-testid={back.testId}
      >
        <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
      </Button>
    </ShortcutTip>
  )
}

export function PageHeader({
  back,
  title,
  crumbs,
  lead,
  product,
  filter,
  display,
  actions,
  primary,
  details,
  size = "default",
  testId = "page-header",
}: {
  back?: HeaderBack
  title?: React.ReactNode
  crumbs?: Crumb[]
  lead?: React.ReactNode
  product?: React.ReactNode
  filter?: React.ReactNode
  display?: React.ReactNode
  actions?: React.ReactNode
  primary?: PrimaryAction
  details?: { open: boolean; onToggle: () => void; shortcut?: string; testId?: string }
  size?: "default" | "pane"
  testId?: string
}) {
  const single = crumbs?.length === 1 && crumbs[0].to === undefined ? crumbs[0] : undefined
  const trail = single ? undefined : crumbs
  const heading = single ? single.label : title
  const deep = (trail?.length ?? 0) > 1
  const right = filter || display || actions || primary || details
  return (
    <header
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-x-2 border-b border-hairline bg-background ps-4 pe-3 phone:px-3",
        size === "pane" ? "h-12" : "min-h-12"
      )}
      data-testid={testId}
    >
      <div className={cn("flex h-12 min-w-0 flex-1 items-center gap-1.5", deep && "phone:basis-full")}>
        {back && <BackButton back={back} />}
        {lead}
        {trail ? (
          <Crumbs crumbs={trail} lead={product} />
        ) : (
          <>
            <ProductSlot product={product} />
            <h1
              className="m-0 min-w-0 truncate text-body font-semibold phone:text-heading"
              data-testid={single?.testId}
            >
              {heading}
            </h1>
          </>
        )}
      </div>
      {right && (
        <div
          className={cn(
            "flex h-12 shrink-0 items-center gap-1.5 phone:[&_[data-label]]:sr-only",
            deep &&
              "phone:h-auto phone:min-h-10 phone:w-full phone:flex-wrap phone:justify-end phone:py-1 phone:not-has-[>:not(:empty)]:hidden"
          )}
        >
          {filter}
          {display}
          {actions}
          {primary && <Primary action={primary} compact={size === "pane"} />}
          {details && <DetailsToggle {...details} />}
        </div>
      )}
    </header>
  )
}
