import { Trans, useLingui } from "@lingui/react/macro"
import { EllipsisIcon, PaperclipIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { MailHtml } from "@/components/mail/MailHtml"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Button } from "@/components/ui/button"
import { Item, ItemContent, ItemMedia } from "@/components/ui/item"
import { Message as MessageFrame, MessageContent } from "@/components/ui/message"
import { Skeleton } from "@/components/ui/skeleton"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { Extras } from "@/features/conversation/messages/Extras"
import { MessageMenu } from "@/features/conversation/messages/MessageMenu"
import { AiMark, Highlight, Time, useWho } from "@/features/conversation/messages/parts"
import { Recipients } from "@/features/conversation/messages/Recipients"
import { bubbleTint } from "@/features/conversation/messages/Said"
import { Unsubscribe } from "@/features/conversation/messages/Unsubscribe"
import { Warnings } from "@/features/conversation/messages/Warnings"
import { ORIGINAL_HEIGHT, type Mail } from "@/features/conversation/messages/useMail"
import type { Message } from "@/lib/api"
import { knownHeight } from "@/lib/emailParts"
import { cn } from "@/lib/utils"

type Props = { m: Message; ctx: ThreadContext; name: string }

function Body({ mail, query }: { mail: Mail; query?: string }) {
  const { waiting, originalHtml, html, text, images, inline, heightKey, slot } = mail
  if (waiting)
    return (
      <div ref={slot}>
        <Skeleton style={{ height: knownHeight(heightKey) ?? ORIGINAL_HEIGHT }} />
      </div>
    )
  if (originalHtml)
    return (
      <MailHtml
        html={originalHtml}
        images={images}
        inline={inline}
        original
        asSent={mail.asSent}
        heightKey={heightKey}
        initialHeight={ORIGINAL_HEIGHT}
      />
    )
  if (html) return <MailHtml html={html} images={images} inline={inline} />
  return (
    <div className="whitespace-pre-wrap" dir="auto">
      <Highlight text={text} query={query} />
    </div>
  )
}

export function FoldedLetter({ m, ctx, name, onOpen }: Props & { onOpen: () => void }) {
  const who = useWho(m, ctx, name)
  return (
    <Item
      size="xs"
      render={<button type="button" onClick={onOpen} aria-expanded={false} />}
      className="flex-nowrap text-start"
      data-message-id={m.id}
    >
      <ItemMedia>
        <PersonAvatar name={who} size="sm" />
      </ItemMedia>
      <ItemContent className="min-w-0 flex-row group-data-[size=xs]/item:gap-2">
        <span className="max-w-2/5 shrink-0 truncate font-medium">{who}</span>
        <span className="min-w-0 truncate text-muted-foreground">{m.body.replace(/\s+/g, " ").trim()}</span>
      </ItemContent>
      {m.attachments.length > 0 && <PaperclipIcon className="size-3.5 text-muted-foreground" />}
      <Time iso={m.created_at} dated />
    </Item>
  )
}

export function Letter({
  m,
  ctx,
  name,
  mail,
  subject,
  latest,
  onFold,
}: Props & { mail: Mail; subject?: string; latest: boolean; onFold?: () => void }) {
  const { t } = useLingui()
  const [recipients, setRecipients] = useState(false)
  const who = useWho(m, ctx, name)
  const e = m.email
  const team = m.direction === "out"
  const several = (e?.to.length ?? 0) + (e?.cc?.length ?? 0) > 1
  const quotable = !mail.waiting && !!e?.quoted && !mail.originalHtml
  return (
    <MessageFrame role="article" tabIndex={-1} className="outline-none" data-message-id={m.id}>
      <MessageContent className="gap-3">
        <header className="flex items-center gap-3">
          <PersonAvatar name={who} />
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex min-w-0 items-baseline gap-2">
              {onFold ? (
                <button
                  type="button"
                  onClick={onFold}
                  aria-expanded
                  title={t`Collapse`}
                  className="truncate font-medium outline-none focus-visible:underline"
                >
                  {who}
                </button>
              ) : (
                <span className="truncate font-medium">{who}</span>
              )}
              <AiMark m={m} />
              <Time iso={m.created_at} dated />
              {e?.auto && (
                <span className="text-xs text-muted-foreground">
                  <Trans>Auto-reply</Trans>
                </span>
              )}
            </div>
            <Recipients m={m} ctx={ctx} open={recipients} onOpenChange={setRecipients} />
          </div>
          <MessageMenu
            m={m}
            ctx={ctx}
            letter={{ mail, several, recipients: { open: recipients, toggle: () => setRecipients((x) => !x) } }}
          />
        </header>
        <Warnings m={m} />
        <Unsubscribe m={m} ctx={ctx} />
        {subject && <p className="font-medium break-words">{subject}</p>}
        <Bubble
          variant={team || (!mail.waiting && !mail.html && !mail.originalHtml) ? "muted" : "ghost"}
          className={cn("w-full max-w-full", team && bubbleTint.team)}
        >
          <BubbleContent className={cn("w-full text-[15px]", ctx.find?.current === m.id && "ring-2 ring-ring")}>
            <Body mail={mail} query={ctx.find?.query} />
            {mail.loadingQuoted && <Skeleton className="mt-2 h-10" />}
            {m.signature_html && (
              <div className="pt-3 opacity-70">
                <MailHtml html={m.signature_html} images />
              </div>
            )}
          </BubbleContent>
        </Bubble>
        {(quotable || (mail.remote && !mail.images)) && (
          <div className="flex gap-2">
            {quotable && (
              <Button
                variant="secondary"
                size="icon-xs"
                onClick={mail.toggleQuoted}
                aria-expanded={mail.quotedShown}
                aria-label={mail.quotedShown ? t`Hide quoted text` : t`Show quoted text`}
              >
                <EllipsisIcon />
              </Button>
            )}
            {!mail.waiting && mail.remote && !mail.images && (
              <Button
                variant="outline"
                size="xs"
                onClick={mail.showImages}
                title={t`Remote images can tell the sender that you opened the mail.`}
              >
                <Trans>Load images</Trans>
              </Button>
            )}
          </div>
        )}
        <ErrorAlert error={mail.error} />
        <Extras m={m} latest={latest} files={mail.listed} />
      </MessageContent>
    </MessageFrame>
  )
}
