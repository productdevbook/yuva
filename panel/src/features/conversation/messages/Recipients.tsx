import { useLingui } from "@lingui/react/macro"
import { ChevronsUpDownIcon } from "lucide-react"

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import type { ThreadContext } from "@/features/conversation/messages/context"
import type { Inbox, Message } from "@/lib/api"

export function addressLine(list: string[] | undefined, inboxes: Inbox[]) {
  return (list ?? []).flatMap((a) => (a.includes("@") ? [a] : (inboxes.find((i) => i.id === a)?.name ?? []))).join(", ")
}

export function Recipients({
  m,
  ctx,
  open,
  onOpenChange,
}: {
  m: Message
  ctx: ThreadContext
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useLingui()
  const e = m.email
  if (!e) return null
  const customer = new Set((ctx.contact?.emails ?? []).map((a) => a.toLowerCase()))
  const others = [...e.to, ...(e.cc ?? []), ...(e.bcc ?? [])].some(
    (a) => a.includes("@") && !customer.has(a.toLowerCase()) && !ctx.isOwnAddress(a)
  )
  const named = (list?: string[]) => addressLine(list, ctx.inboxes)
  const rows = [
    [t`From`, e.from],
    [t`To`, named(e.to)],
    [t`Cc`, named(e.cc)],
    [t`Bcc`, named(e.bcc)],
  ].filter(([, value]) => value)
  const line = rows
    .slice(1)
    .map(([label, value]) => `${label} ${value}`)
    .join(" · ")
  if (!others && !open) return null
  return (
    <Collapsible open={open} onOpenChange={onOpenChange} className="max-w-full min-w-0">
      {others && (
        <CollapsibleTrigger
          aria-label={t`Recipients`}
          className="flex max-w-full items-center gap-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:underline"
        >
          <span className="truncate">{line || e.from}</span>
          <ChevronsUpDownIcon className="size-3 shrink-0" />
        </CollapsibleTrigger>
      )}
      <CollapsibleContent>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 pt-1 text-xs text-muted-foreground">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt>{label}</dt>
              <dd className="min-w-0 break-words text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      </CollapsibleContent>
    </Collapsible>
  )
}
