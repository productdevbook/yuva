import { cn } from "@/lib/utils"

const BOX = {
  customer: "w-full border-line bg-surface",
  team: "ms-auto w-fit border-transparent bg-team",
  note: "w-full border-transparent bg-note",
  draft: "w-full border-dashed border-line-strong bg-surface",
  failed: "w-full border-bad/50 bg-surface",
}

export function Said({
  id,
  team,
  tint = team ? "team" : "customer",
  who,
  mark,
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
  mark?: React.ReactNode
  label?: React.ReactNode
  time?: React.ReactNode
  menu?: React.ReactNode
  footer?: React.ReactNode
  found?: boolean
  faded?: boolean
  text?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <div
      role="article"
      tabIndex={-1}
      data-slot="message"
      data-message-id={id}
      className={cn(
        "flex max-w-[720px] min-w-0 flex-col rounded-xl border px-4 py-3 text-sm outline-none max-sm:max-w-[92%]",
        BOX[tint],
        found && "ring-2 ring-ring",
        faded && "opacity-60"
      )}
    >
      <div className="mb-1 flex min-h-6 min-w-0 items-center gap-2 text-[13px] leading-[18px] text-ink-quiet">
        {who && <span className="truncate font-semibold text-ink">{who}</span>}
        {mark}
        {time}
        {label && <span className="min-w-0 truncate text-xs font-medium">{label}</span>}
        {menu && <span className="-me-2 ms-auto flex shrink-0 items-center gap-1">{menu}</span>}
      </div>
      {text && (
        <div dir="auto" className="leading-5 wrap-anywhere whitespace-pre-wrap">
          {text}
        </div>
      )}
      {children && <div className="flex flex-col gap-2 pt-2 empty:hidden">{children}</div>}
      {footer && <div className="pt-1 text-xs text-ink-quiet">{footer}</div>}
    </div>
  )
}
