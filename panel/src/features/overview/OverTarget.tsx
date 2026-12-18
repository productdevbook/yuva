import { Plural } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { inboxHref } from "@/features/inbox/address"
import { cn } from "@/lib/utils"

export function overTargetHref(product?: string) {
  return inboxHref("", { view: "all", sla_state: "breached", automatic: "false", product })
}

export function OverTarget({ count, product, className }: { count: number; product?: string; className?: string }) {
  if (count <= 0) return null
  return (
    <Link
      to={overTargetHref(product)}
      className={cn("relative z-10 text-sm font-medium text-late hover:underline", className)}
    >
      <Plural value={count} one="# is over the reply time target" other="# are over the reply time target" />
    </Link>
  )
}
