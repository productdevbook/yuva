import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, PaperclipIcon } from "lucide-react"
import { useState } from "react"

import { ErrorLine } from "@/components/common/ErrorLine"
import { Button } from "@/components/ui/button"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { MailBody, QuotedToggle, useMail } from "@/features/conversation/messages/EmailBody"
import { Extras } from "@/features/conversation/messages/Extras"
import { Highlight } from "@/features/conversation/messages/Highlight"
import { MessageMenu } from "@/features/conversation/messages/MessageMenu"
import { hitClass, teamClass, textClass, Time, useWho, Who } from "@/features/conversation/messages/parts"
import type { Message } from "@/lib/api"
import { cn } from "@/lib/utils"

function addresses(list: string[] | undefined, ctx: ThreadContext) {
  return (list ?? [])
    .flatMap((a) => (a.includes("@") ? [a] : (ctx.inboxes.find((i) => i.id === a)?.name ?? [])))
    .join(", ")
}

function Warnings({ m }: { m: Message }) {
  const e = m.email
  if (!e) return null
  return (
    <>
      {e.auto && (
        <span className="text-caption text-muted-foreground">
          <Trans>Auto-reply</Trans>
        </span>
      )}
      {e.dmarc === "fail" && (
        <p className="m-0 text-small text-destructive">
          <Trans>The sender's domain did not authorize this mail. It may be forged.</Trans>
        </p>
      )}
      {e.unverified_sender && (
        <p className="m-0 text-small text-warning" data-testid="unverified-sender">
          <Trans>
            The visitor typed {e.from} in the chat and has not confirmed it yet. This reply came from that address, so
            it may not be from the visitor.
          </Trans>
        </p>
      )}
    </>
  )
}

function Addresses({
  m,
  ctx,
  open,
  onOpen,
}: {
  m: Message
  ctx: ThreadContext
  open: boolean
  onOpen: (open: boolean) => void
}) {
  const { t } = useLingui()
  const e = m.email
  if (!e) return null
  const customer = ctx.contact?.emails.map((a) => a.toLowerCase()) ?? []
  const others = (list?: string[]) =>
    (list ?? []).filter((a) => a.includes("@") && !customer.includes(a.toLowerCase()) && !ctx.isOwnAddress(a))
  const line = [
    [t`From`, others(m.direction === "in" ? [e.from] : [])],
    [t`To`, others(e.to)],
    [t`Cc`, others(e.cc)],
    [t`Bcc`, others(e.bcc)],
  ]
    .filter(([, list]) => list.length > 0)
    .map(([label, list]) => `${String(label)} ${(list as string[]).join(", ")}`)
    .join(" · ")
  if (!line && !open) return null
  const rows = [
    [t`From`, e.from, "mail-from"],
    [t`To`, addresses(e.to, ctx), "email-to"],
    [t`Cc`, addresses(e.cc, ctx), "email-cc"],
    [t`Bcc`, addresses(e.bcc, ctx), "email-bcc"],
  ].filter((r) => r[1])
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => onOpen(!open)}
        className="flex max-w-full items-center gap-1 rounded-sm text-start text-caption text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        title={t`Recipients`}
        data-testid="email-recipients-toggle"
      >
        <span className="min-w-0 truncate">{open ? <Trans>Recipients</Trans> : line}</span>
        <ChevronDownIcon aria-hidden className={cn("size-3.5 shrink-0", open && "rotate-180")} />
      </button>
      {open && (
        <dl className="m-0 mt-1 grid grid-cols-kv gap-x-3 gap-y-0.5 text-caption" data-testid="email-recipients">
          {rows.map(([label, value, id]) => (
            <div key={id} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="m-0 min-w-0 break-words" data-testid={id}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </>
  )
}

export function FoldedLetter({
  m,
  ctx,
  name,
  onOpen,
}: {
  m: Message
  ctx: ThreadContext
  name: string
  onOpen: () => void
}) {
  const who = useWho(m, ctx, name)
  return (
    <div className={cn(m.direction === "out" && cn(teamClass, "my-1 rounded-lg"))}>
      <button
        type="button"
        onClick={onOpen}
        aria-expanded={false}
        className="flex w-full min-w-0 items-baseline gap-2 rounded-sm py-2 text-start text-body outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        data-testid="letter-folded"
        data-message-id={m.id}
      >
        <b className="max-w-2/5 shrink-0 truncate font-medium">{who}</b>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{m.body.replace(/\s+/g, " ").trim()}</span>
        {m.attachments.length > 0 && <PaperclipIcon className="size-3.5 shrink-0 self-center text-muted-foreground" />}
        <Time iso={m.created_at} dated />
      </button>
    </div>
  )
}

export function Letter({
  m,
  ctx,
  name,
  subject,
  latest,
  onFold,
}: {
  m: Message
  ctx: ThreadContext
  name: string
  subject?: string
  latest: boolean
  onFold?: () => void
}) {
  const { t } = useLingui()
  const mail = useMail(m, ctx.expandQuoted)
  const [addressed, setAddressed] = useState(false)
  const who = useWho(m, ctx, name)
  const e = m.email
  const several = (e?.to.length ?? 0) + (e?.cc?.length ?? 0) > 1
  const plain = !mail.html && !mail.waiting && !mail.originalHtml
  const onFilter = ctx.onFilter && e && m.direction === "in" ? () => ctx.onFilter?.(m) : undefined
  return (
    <article
      tabIndex={-1}
      className={cn(
        "group/message min-w-0 outline-none",
        m.direction === "out" ? cn(teamClass, "my-3 rounded-lg py-2.5") : "py-4"
      )}
      data-testid="message"
      data-kind="email"
      data-message-id={m.id}
    >
      <header className="flex min-w-0 items-center gap-2">
        {onFold ? (
          <button
            type="button"
            onClick={onFold}
            aria-expanded
            title={t`Collapse`}
            className="flex min-w-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Who title={e?.from}>{who}</Who>
          </button>
        ) : (
          <Who title={e?.from}>{who}</Who>
        )}
        <Time iso={m.created_at} dated />
        <span className="flex-1" />
        <MessageMenu
          m={m}
          ctx={ctx}
          several={several}
          letter={{ mail, onFilter, onRecipients: e && !addressed ? () => setAddressed(true) : undefined }}
        />
      </header>
      <Addresses m={m} ctx={ctx} open={addressed} onOpen={setAddressed} />
      <Warnings m={m} />
      {subject && (
        <p className="m-0 mt-2 text-body font-semibold break-words" data-testid="email-subject">
          {subject}
        </p>
      )}
      <div
        className={cn(
          "min-w-0 text-reading",
          onFold || !plain ? "mt-3" : "mt-0.5",
          (mail.originalHtml || mail.waiting) && "overflow-hidden rounded-lg border",
          ctx.find?.current === m.id && hitClass
        )}
      >
        {plain ? (
          <p className={cn("m-0", textClass)} dir="auto">
            <Highlight text={mail.text} query={ctx.find?.query} />
          </p>
        ) : (
          <MailBody mail={mail} />
        )}
      </div>
      <div className="mt-2 flex items-center gap-2 empty:hidden">
        <QuotedToggle mail={mail} />
        {!mail.waiting && mail.remote && !mail.images && (
          <Button
            variant="plain"
            size="xs"
            onClick={mail.showImages}
            title={t`Remote images can tell the sender that you opened the mail.`}
            data-testid="load-images"
          >
            <Trans>Load images</Trans>
          </Button>
        )}
        <ErrorLine error={mail.error} className="text-caption" />
      </div>
      <Extras m={m} latest={latest} files={mail.listed} />
    </article>
  )
}
