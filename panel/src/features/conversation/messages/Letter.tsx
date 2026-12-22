import { Trans, useLingui } from "@lingui/react/macro"
import { EllipsisIcon, PaperclipIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { MailHtml } from "@/components/mail/MailHtml"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { Extras } from "@/features/conversation/messages/Extras"
import { MessageMenu } from "@/features/conversation/messages/MessageMenu"
import { AiMark, Highlight, Time, useWho } from "@/features/conversation/messages/parts"
import { Recipients } from "@/features/conversation/messages/Recipients"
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
  const team = m.direction === "out"
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-expanded={false}
      data-message-id={m.id}
      className={cn(
        "flex w-full max-w-[720px] min-w-0 items-center gap-2 rounded-xl border px-4 py-2 text-start text-[13px] leading-[18px] outline-none hover:bg-neutral-tint focus-visible:ring-2 focus-visible:ring-ring",
        team ? "border-transparent bg-team" : "border-line bg-surface"
      )}
    >
      <span className="max-w-2/5 shrink-0 truncate font-semibold">{who}</span>
      <span className="min-w-0 flex-1 truncate text-ink-quiet">{m.body.replace(/\s+/g, " ").trim()}</span>
      {m.attachments.length > 0 && <PaperclipIcon aria-hidden className="size-3.5 shrink-0 text-ink-quiet" />}
      <Time iso={m.created_at} dated />
    </button>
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
    <article
      tabIndex={-1}
      data-message-id={m.id}
      className={cn(
        "flex w-full max-w-[720px] min-w-0 flex-col gap-3 rounded-xl border px-4 py-3 text-sm outline-none",
        team ? "border-transparent bg-team" : "border-line bg-surface",
        ctx.find?.current === m.id && "ring-2 ring-ring"
      )}
    >
      <header className="flex min-w-0 items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-h-6 min-w-0 items-center gap-2 text-[13px] leading-[18px] text-ink-quiet">
            {onFold ? (
              <button
                type="button"
                onClick={onFold}
                aria-expanded
                title={t`Collapse`}
                className="truncate font-semibold text-ink outline-none focus-visible:underline"
              >
                {who}
              </button>
            ) : (
              <span className="truncate font-semibold text-ink">{who}</span>
            )}
            <AiMark m={m} />
            <Time iso={m.created_at} dated />
            {e?.auto && (
              <span className="text-xs">
                <Trans>Auto-reply</Trans>
              </span>
            )}
          </div>
          <Recipients m={m} ctx={ctx} open={recipients} onOpenChange={setRecipients} />
        </div>
        <span className="-me-2 shrink-0">
          <MessageMenu
            m={m}
            ctx={ctx}
            letter={{ mail, several, recipients: { open: recipients, toggle: () => setRecipients((x) => !x) } }}
          />
        </span>
      </header>
      <Warnings m={m} />
      <Unsubscribe m={m} ctx={ctx} />
      {subject && <p className="font-medium break-words">{subject}</p>}
      <div className="w-full min-w-0 leading-5">
        <Body mail={mail} query={ctx.find?.query} />
        {mail.loadingQuoted && <Skeleton className="mt-2 h-10" />}
        {m.signature_html && (
          <div className="pt-3 opacity-70">
            <MailHtml html={m.signature_html} images />
          </div>
        )}
      </div>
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
    </article>
  )
}
