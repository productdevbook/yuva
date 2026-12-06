import { Trans } from "@lingui/react/macro"

import { initials } from "@/lib/format"
import { cn } from "@/lib/utils"

export const bubbleTint = {
  customer: undefined,
  team: "*:data-[slot=bubble-content]:bg-team",
  note: "*:data-[slot=bubble-content]:bg-note",
  draft: undefined,
  failed: undefined,
}

const BOX = {
  customer: "",
  team: "border-primary/20 bg-team",
  note: "border-warn/30 bg-note",
  draft: "border-dashed",
  failed: "border-destructive/50",
}

const HEAD = {
  customer: "bg-band",
  team: "border-primary/15 bg-team-head",
  note: "border-warn/20",
  draft: "bg-band",
  failed: "bg-destructive/5",
}

export function Said({
  id,
  team,
  tint = team ? "team" : "customer",
  who,
  label,
  time,
  menu,
  footer,
  found,
  faded,
  text,
  children,
}: {
  id?: string
  team: boolean
  tint?: "customer" | "team" | "note" | "draft" | "failed"
  who?: React.ReactNode
  label?: React.ReactNode
  time?: React.ReactNode
  menu?: React.ReactNode
  footer?: React.ReactNode
  found?: boolean
  faded?: boolean
  text?: React.ReactNode
  children?: React.ReactNode
}) {
  const name = typeof who === "string" ? who : ""
  return (
    <div
      role="article"
      tabIndex={-1}
      data-slot="message"
      data-message-id={id}
      className={cn("flex w-full min-w-0 gap-3 outline-none", faded && "opacity-60")}
    >
      <span
        aria-hidden
        className={cn(
          "mt-1 grid size-8 shrink-0 place-items-center rounded-full text-xs font-medium max-sm:hidden",
          team ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
        )}
      >
        {name ? initials(name) : null}
      </span>
      <div
        className={cn(
          "min-w-0 flex-1 overflow-hidden rounded-lg border text-sm",
          BOX[tint],
          found && "ring-2 ring-ring"
        )}
      >
        <div className={cn("flex min-w-0 items-center gap-2 border-b px-4 py-1.5", HEAD[tint])}>
          {who && <span className="truncate font-medium">{who}</span>}
          {time && (
            <span className="shrink-0 text-muted-foreground">
              <Trans>wrote</Trans> · {time}
            </span>
          )}
          {label && <span className="min-w-0 truncate text-xs">{label}</span>}
          <span className="ms-auto flex shrink-0 items-center gap-1">
            {(tint === "customer" || tint === "team") && (
              <span
                className={cn(
                  "rounded-full border px-2 text-xs leading-5",
                  team ? "border-primary/25 text-primary" : "text-muted-foreground"
                )}
              >
                {team ? <Trans>Team</Trans> : <Trans>Customer</Trans>}
              </span>
            )}
            {menu}
          </span>
        </div>
        {text && (
          <div dir="auto" className="px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap">
            {text}
          </div>
        )}
        {children && <div className="flex flex-col gap-2 px-4 pb-3 empty:hidden">{children}</div>}
        {footer && <div className="px-4 pb-2 text-xs text-muted-foreground">{footer}</div>}
      </div>
    </div>
  )
}
