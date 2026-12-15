import { useLingui } from "@lingui/react/macro"
import { EllipsisIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { MailHtml } from "@/components/mail/MailHtml"
import { Button } from "@/components/ui/button"
import { withoutCardLines } from "@/features/conversation/messages/ArticleCards"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { Extras } from "@/features/conversation/messages/Extras"
import { Formatted, isFormatted } from "@/features/conversation/messages/Formatted"
import { Letter } from "@/features/conversation/messages/Letter"
import { MessageMenu } from "@/features/conversation/messages/MessageMenu"
import { Highlight, Time, useWho } from "@/features/conversation/messages/parts"
import { Recipients } from "@/features/conversation/messages/Recipients"
import { isWide } from "@/features/conversation/messages/rows"
import { Said } from "@/features/conversation/messages/Said"
import { Unsubscribe } from "@/features/conversation/messages/Unsubscribe"
import { useMail, type Mail } from "@/features/conversation/messages/useMail"
import { Warnings } from "@/features/conversation/messages/Warnings"
import type { Message } from "@/lib/api"
import { cn } from "@/lib/utils"

type Props = {
  m: Message
  ctx: ThreadContext
  name: string
  subject?: string
  latest: boolean
}

function MailBubble({ m, ctx, name, first, subject, latest, mail }: Props & { first: boolean; mail: Mail }) {
  const { t } = useLingui()
  const who = useWho(m, ctx, name)
  const [recipients, setRecipients] = useState(false)
  const e = m.email
  const team = m.direction === "out"
  const several = (e?.to.length ?? 0) + (e?.cc?.length ?? 0) > 1
  const body = withoutCardLines(m.body, m.cards)
  const quotable = !!e?.quoted
  return (
    <Said
      id={m.id}
      team={team}
      who={first && who}
      label={e?.auto && t`Auto-reply`}
      time={<Time iso={m.created_at} />}
      menu={
        <MessageMenu
          m={m}
          ctx={ctx}
          letter={{ mail, several, recipients: { open: recipients, toggle: () => setRecipients((x) => !x) } }}
        />
      }
      found={ctx.find?.current === m.id}
      text={
        (subject || body || m.signature_html) && (
          <>
            {subject && <span className="block font-medium">{subject}</span>}
            {isFormatted(m) && !ctx.find?.query ? (
              <Formatted m={m} />
            ) : (
              body && <Highlight text={body} query={ctx.find?.query} />
            )}
            {m.signature_html && (
              <div className="pt-3 whitespace-normal opacity-70">
                <MailHtml html={m.signature_html} images />
              </div>
            )}
          </>
        )
      }
    >
      <div className={cn("flex min-w-0 flex-col gap-1.5", team ? "items-end" : "items-start")}>
        <Warnings m={m} />
        <Unsubscribe m={m} ctx={ctx} />
        <Recipients m={m} ctx={ctx} open={recipients} onOpenChange={setRecipients} />
        {quotable && (
          <Button
            variant="secondary"
            size="icon-xs"
            onClick={mail.toggleQuoted}
            aria-expanded={mail.quotedShown}
            aria-label={t`Show quoted text`}
          >
            <EllipsisIcon />
          </Button>
        )}
        <ErrorAlert error={mail.error} />
        <Extras m={m} latest={latest} files={mail.listed} />
      </div>
    </Said>
  )
}

export function MailMessage({ onFold, first, ...props }: Props & { first: boolean; onFold?: () => void }) {
  const mail = useMail(props.m, props.ctx.expandQuoted, props.ctx.imagesShown)
  const wide = isWide(props.m) || !!mail.originalHtml || mail.waiting || mail.quotedShown
  if (wide) return <Letter {...props} mail={mail} onFold={onFold} />
  return <MailBubble {...props} first={first} mail={mail} />
}
