import { useLingui } from "@lingui/react/macro"

import { formatDateTime, formatShort } from "@/components/common/text"
import { timeOf, useAuthorName, type ThreadContext } from "@/features/conversation/messages/context"
import type { Message } from "@/lib/api"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { memberName } from "@/lib/workspace"

export const hitClass = "rounded-sm ring-2 ring-warning ring-offset-4 ring-offset-background"

export const teamClass = "-mx-3 bg-raise px-3"

export const textClass = "text-reading break-words whitespace-pre-wrap"

export function Time({ iso, dated, className }: { iso: string; dated?: boolean; className?: string }) {
  const { i18n } = useLingui()
  return (
    <time
      className={cn("shrink-0 text-caption text-muted-foreground", className)}
      dateTime={iso}
      title={formatDateTime(iso, i18n.locale)}
    >
      {dated ? formatShort(iso, i18n.locale) : timeOf(iso, i18n.locale)}
    </time>
  )
}

export function useWho(m: Message, ctx: ThreadContext, name: string) {
  const { t } = useLingui()
  const me = useSession().membership.member_id
  const author = useAuthorName(m, ctx)
  const by = useAuthorName({ ...m, author: m.sent_by ?? m.author }, ctx)
  if (m.rule) {
    const rule = m.rule.name
    return t`by rule ${rule}`
  }
  if (m.direction === "in") {
    const from = m.email?.from?.toLowerCase()
    const other = !!from && !!ctx.contact && !ctx.contact.emails.some((e) => e.toLowerCase() === from)
    return m.author.type === "contact" && !other && !m.imported_author ? name : author
  }
  if (m.on_behalf_of_member_id) {
    const owner = ctx.members.get(m.on_behalf_of_member_id)
    const ownerName = owner ? memberName(owner) : t`Deleted member`
    return t`${author} on behalf of ${ownerName}`
  }
  if (m.sent_by && by !== author) return t`${author}, sent by ${by}`
  return m.author.type === "member" && m.author.member_id === me && !m.author.via ? t`You` : author
}

export function Who({ children, title }: { children: string; title?: string }) {
  return (
    <b className="min-w-0 truncate text-body font-semibold text-foreground" title={title}>
      {children}
    </b>
  )
}
