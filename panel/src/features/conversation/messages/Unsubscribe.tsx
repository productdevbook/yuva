import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, MailMinusIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useCurrent } from "@/features/conversation/current"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { canUnsubscribe, leaveLink } from "@/features/conversation/messages/leave"
import type { Message, MessageUnsubscribe } from "@/lib/api"
import { formatDate } from "@/lib/format"

export function LeaveLink({ unsubscribe }: { unsubscribe: MessageUnsubscribe }) {
  const link = leaveLink(unsubscribe)
  if (!link) return null
  const { href, label, mail } = link
  const props = {
    href,
    target: mail ? undefined : "_blank",
    rel: "noopener noreferrer",
    className: "underline underline-offset-3",
  }
  return (
    <span className="min-w-0 text-xs break-words text-muted-foreground">
      {mail ? (
        <Trans>
          To unsubscribe, write to <a {...props}>{label}</a>
        </Trans>
      ) : (
        <Trans>
          To unsubscribe, open the sender’s page: <a {...props}>{label}</a>
        </Trans>
      )}
    </span>
  )
}

export function Unsubscribe({ m, ctx }: { m: Message; ctx: ThreadContext }) {
  const { i18n } = useLingui()
  const { c } = useCurrent()
  const u = m.email?.unsubscribe
  if (!u || m.direction !== "in" || c.inbox_purpose !== "mail") return null
  if (u.unsubscribed_at) {
    const date = formatDate(u.unsubscribed_at, i18n.locale)
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <CheckIcon aria-hidden className="size-3.5 shrink-0 text-good" />
        <Trans>Unsubscribed on {date}</Trans>
      </p>
    )
  }
  if (!canUnsubscribe(m) || !ctx.onUnsubscribe) return <LeaveLink unsubscribe={u} />
  return (
    <Button variant="outline" size="xs" className="self-start" onClick={() => ctx.onUnsubscribe?.(m)}>
      <MailMinusIcon data-icon="inline-start" />
      <Trans context="leave a sender's mailing list">Unsubscribe</Trans>
    </Button>
  )
}
