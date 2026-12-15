import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { useAuthorName, type ThreadContext } from "@/features/conversation/messages/context"
import { DeliveryState } from "@/features/conversation/messages/Delivery"
import { Files } from "@/features/conversation/messages/Files"
import { LeftOut } from "@/features/conversation/messages/LeftOut"
import { Highlight, Time } from "@/features/conversation/messages/parts"
import { Said } from "@/features/conversation/messages/Said"
import { useDraftActions } from "@/features/conversation/queries"
import type { Message } from "@/lib/api"

export function Forward({ m, ctx }: { m: Message; ctx: ThreadContext }) {
  const { t } = useLingui()
  const incoming = m.direction === "in"
  const named = useAuthorName(m, ctx)
  const author = incoming && m.email?.from ? m.email.from : named
  const { send, discard } = useDraftActions()
  const busy = send.isPending || discard.isPending
  const f = m.forward
  const facts = f && [
    `${t`To`} ${f.to.join(", ")}`,
    f.scope === "message" ? t`This message` : t`The conversation`,
    f.attachments ? t`with attachments` : t`without attachments`,
  ]
  return (
    <Said
      id={m.id}
      team={!incoming}
      tint="note"
      who={
        m.draft ? (
          <Trans>Forward draft by {author}</Trans>
        ) : incoming ? (
          <Trans>Answer to a forward from {author}</Trans>
        ) : (
          <Trans>Forwarded by {author}</Trans>
        )
      }
      label={<Trans>Only the team sees this</Trans>}
      time={<Time iso={m.created_at} />}
      found={ctx.find?.current === m.id}
      text={m.body.trim() && <Highlight text={m.body} query={ctx.find?.query} />}
      footer={!incoming && facts?.join(" · ")}
    >
      <Files items={m.attachments} />
      <LeftOut m={m} />
      {m.delivery && m.delivery.state !== "sent" && <DeliveryState m={m} />}
      {m.draft && (
        <div data-slot="draft-actions" className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => discard.mutate(m)} disabled={busy}>
            <Trans>Discard</Trans>
          </Button>
          <Button size="sm" onClick={() => send.mutate(m)} disabled={busy}>
            <Trans>Send</Trans>
          </Button>
        </div>
      )}
      <ErrorAlert error={send.error ?? discard.error} />
    </Said>
  )
}
