import { cn } from "@/lib/utils"

const BOX = {
  customer: "w-full",
  team: "y-us ms-auto w-fit",
  note: "y-note w-full",
  draft: "w-full border-dashed border-(--c2)",
  failed: "w-full border-(--ba)/50",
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
    <article
      tabIndex={-1}
      data-slot="message"
      data-message-id={id}
      className={cn(
        "y-msg flex min-w-0 flex-col outline-none max-sm:max-w-[92%]",
        BOX[tint],
        found && "ring-2 ring-ring",
        faded && "opacity-60"
      )}
    >
      <div className="y-mh2 min-h-6 min-w-0">
        {who && <b className="y-el">{who}</b>}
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
      {footer && <div className="y-s12 y-q pt-1">{footer}</div>}
    </article>
  )
}
