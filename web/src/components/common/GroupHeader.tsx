import { useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, PlusIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function GroupHeader({
  name,
  count,
  icon,
  color,
  open,
  onToggle,
  onAdd,
  addLabel,
  action,
  titleId,
  variant = "band",
  testId,
}: {
  name: React.ReactNode
  count?: React.ReactNode
  icon?: React.ReactNode
  color?: string
  open?: boolean
  onToggle?: () => void
  onAdd?: () => void
  addLabel?: string
  action?: React.ReactNode
  titleId?: string
  variant?: "band" | "plain"
  testId?: string
}) {
  const { t, i18n } = useLingui()
  const shownCount = typeof count === "number" ? new Intl.NumberFormat(i18n.locale).format(count) : count
  if (variant === "plain") {
    const inner = (
      <>
        {icon}
        {color !== undefined && (
          <span
            aria-hidden
            className="size-2.5 shrink-0 rounded-mark bg-muted-foreground"
            style={color ? { backgroundColor: color } : undefined}
          />
        )}
        <span className="min-w-0 truncate">{name}</span>
        {shownCount !== undefined && <span className="text-faint tabular-nums">{shownCount}</span>}
      </>
    )
    const plain =
      "flex h-8 w-full shrink-0 items-center gap-2 px-4 text-start text-caption font-medium text-faint outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    return onToggle ? (
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={cn(plain, "hover:text-fg2")}
        data-testid={testId}
      >
        {inner}
      </button>
    ) : (
      <div className={plain} data-testid={testId}>
        {inner}
      </div>
    )
  }
  if (!onToggle)
    return (
      <div
        className="flex h-8 shrink-0 items-center gap-2 border-b border-hairline bg-band ps-4 pe-2 text-small phone:ps-3"
        data-testid={testId}
      >
        {icon}
        <h2 id={titleId} className="m-0 min-w-0 truncate text-small font-medium">
          {name}
        </h2>
        {shownCount !== undefined && <span className="text-muted-foreground tabular-nums">{shownCount}</span>}
        <span className="flex-1" />
        {action}
      </div>
    )
  return (
    <div
      className="group/group flex h-8 items-center gap-1 border-b border-hairline bg-band ps-2 pe-2 phone:ps-1.5"
      data-testid={testId}
    >
      <Button
        variant="ghost"
        size="bar"
        onClick={onToggle}
        aria-expanded={open}
        className="min-w-0 flex-1 justify-start gap-2 px-1.5 font-normal text-foreground hover:bg-transparent"
      >
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "size-3 text-muted-foreground transition-transform duration-120",
            !open && "-rotate-90 rtl:rotate-90"
          )}
        />
        {icon}
        {color !== undefined && (
          <span
            aria-hidden
            className="size-2.5 shrink-0 rounded-mark bg-muted-foreground"
            style={color ? { backgroundColor: color } : undefined}
          />
        )}
        <span className="min-w-0 truncate font-medium">{name}</span>
        {shownCount !== undefined && <span className="text-muted-foreground tabular-nums">{shownCount}</span>}
      </Button>
      {onAdd && (
        <Button
          variant="ghost"
          size="icon-bar"
          onClick={onAdd}
          aria-label={addLabel ?? t`Add`}
          title={addLabel ?? t`Add`}
          className="opacity-0 group-hover/group:opacity-100 focus-visible:opacity-100 phone:opacity-100"
        >
          <PlusIcon aria-hidden />
        </Button>
      )}
      {action}
    </div>
  )
}
