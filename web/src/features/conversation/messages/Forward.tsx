import { Trans } from "@lingui/react/macro"

import { ErrorLine } from "@/components/common/ErrorLine"
import { Button } from "@/components/ui/button"
import { Attachments } from "@/features/conversation/messages/Attachments"
import { useAuthorName, type ThreadContext } from "@/features/conversation/messages/context"
import { DeliveryState } from "@/features/conversation/messages/DeliveryState"
import { Highlight } from "@/features/conversation/messages/Highlight"
import { noteClass } from "@/features/conversation/messages/Note"
import { hitClass, textClass, Time } from "@/features/conversation/messages/parts"
import { useDraftActions } from "@/features/conversation/queries"
import type { Message } from "@/lib/api"
import { cn } from "@/lib/utils"

function Facts({ m }: { m: Message }) {
  const f = m.forward
  if (!f) return null
  const to = f.to.join(", ")
  return (
    <p className="m-0 text-caption text-note-ink" data-testid="forward-facts">
      <Trans>To</Trans> <span dir="ltr">{to}</span>
      {" · "}
      <span data-testid="forward-scope">
        {f.scope === "message" ? <Trans>This message</Trans> : <Trans>The conversation</Trans>}
      </span>
      {" · "}
      {f.attachments ? <Trans>with attachments</Trans> : <Trans>without attachments</Trans>}
    </p>
  )
}

export function Forward({ m, ctx }: { m: Message; ctx: ThreadContext }) {
  const incoming = m.direction === "in"
  const named = useAuthorName(m, ctx)
  const author = incoming && m.email?.from ? m.email.from : named
  return (
    <article
      tabIndex={-1}
      className={noteClass}
      data-testid={incoming ? "forward-answer" : "forward"}
      data-message-id={m.id}
    >
      <header className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <b className="text-body font-semibold">
          {incoming ? <Trans>Answer to a forward from {author}</Trans> : <Trans>Forwarded by {author}</Trans>}
        </b>
        <span className="text-caption text-note-ink" data-testid="members-only">
          <Trans>Only the team sees this</Trans>
        </span>
        <Time iso={m.created_at} />
      </header>
      {!incoming && <Facts m={m} />}
      {m.body.trim() && (
        <p className={cn("m-0 mt-1", textClass, ctx.find?.current === m.id && hitClass)} dir="auto">
          <Highlight text={m.body} query={ctx.find?.query} />
        </p>
      )}
      <div className="mt-2 flex flex-col items-start gap-2 empty:hidden">
        <Attachments items={m.attachments} />
        {m.delivery && m.delivery.state !== "sent" && <DeliveryState d={m.delivery} />}
      </div>
    </article>
  )
}

export function ForwardDraft({ m, ctx }: { m: Message; ctx: ThreadContext }) {
  const author = useAuthorName(m, ctx)
  const { send, discard } = useDraftActions()
  const busy = send.isPending || discard.isPending
  return (
    <article className={noteClass} data-testid="forward-draft" data-message-id={m.id}>
      <header className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <b className="text-body font-semibold">
          <Trans>Forward draft by {author}</Trans>
        </b>
        <span className="text-caption text-note-ink" data-testid="members-only">
          <Trans>Members only</Trans>
        </span>
      </header>
      <Facts m={m} />
      {m.body.trim() && (
        <p className={cn("m-0 mt-1", textClass)} dir="auto">
          {m.body}
        </p>
      )}
      <div className="mt-2 flex gap-1" data-testid="draft-actions">
        <Button variant="line" size="bar-tall" onClick={() => send.mutate(m)} disabled={busy} data-testid="draft-send">
          <Trans>Send</Trans>
        </Button>
        <Button
          variant="plain"
          size="bar-tall"
          onClick={() => discard.mutate(m)}
          disabled={busy}
          data-testid="draft-discard"
        >
          <Trans>Discard</Trans>
        </Button>
      </div>
      <ErrorLine error={send.error ?? discard.error} className="text-caption" />
    </article>
  )
}
