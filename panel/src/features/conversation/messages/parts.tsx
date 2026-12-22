import { Trans, useLingui } from "@lingui/react/macro"

import { Badge } from "@/components/ui/badge"
import { timeOf, useAuthorName, type ThreadContext } from "@/features/conversation/messages/context"
import type { Message } from "@/lib/api"
import { formatDateTime, formatShort } from "@/lib/format"
import { foldText } from "@/lib/highlight"
import { useSession } from "@/lib/session"
import { memberName } from "@/lib/workspace"

export function Time({ iso, dated }: { iso: string; dated?: boolean }) {
  const { i18n } = useLingui()
  return (
    <time
      className="shrink-0 text-xs font-normal text-muted-foreground"
      dateTime={iso}
      title={formatDateTime(iso, i18n.locale)}
    >
      {dated ? formatShort(iso, i18n.locale) : timeOf(iso, i18n.locale)}
    </time>
  )
}

export function AiMark({ m }: { m: Message }) {
  return m.author.ai ? (
    <Badge variant="outline">
      <Trans>AI</Trans>
    </Badge>
  ) : null
}

export function Highlight({ text, query }: { text: string; query?: string }) {
  const q = query?.trim() ? foldText(query.trim()) : ""
  if (!q) return text
  const folded = foldText(text)
  const parts: React.ReactNode[] = []
  let from = 0
  for (let at = folded.indexOf(q); at >= 0; at = folded.indexOf(q, at + q.length)) {
    parts.push(text.slice(from, at), <mark key={at}>{text.slice(at, at + q.length)}</mark>)
    from = at + q.length
  }
  parts.push(text.slice(from))
  return parts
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
