import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Field, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useReplyToLinked, type LinkSubject } from "@/features/linked/queries"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"

export function ReplyDialog({
  subject,
  open,
  initialBody,
  onClose,
  onSent,
}: {
  subject: LinkSubject
  open: number
  initialBody: string
  onClose: () => void
  onSent: (id: string) => void
}) {
  const { t } = useLingui()
  const send = useReplyToLinked(subject)
  const [body, setBody] = useState(initialBody)
  const [close, setClose] = useState(false)
  const [sure, setSure] = useState(false)
  if (sure)
    return (
      <LinkForm
        title={<Trans>Send this reply?</Trans>}
        description={
          <>
            <Trans>Open conversations that get this reply: {open}</Trans>{" "}
            {close ? (
              <Trans>
                Each conversation is closed after the reply. Customers get it right away and it cannot be recalled.
              </Trans>
            ) : (
              <Trans>The conversations stay open. Customers get it right away and it cannot be recalled.</Trans>
            )}
          </>
        }
        submit={<Trans>Send reply</Trans>}
        busy={send.isPending}
        ready
        error={send.error}
        onSubmit={() => send.mutate({ body: body.trim(), close }, { onSuccess: (r) => onSent(r.id) })}
        onClose={() => setSure(false)}
      >
        <p dir="auto" className="max-h-64 overflow-y-auto text-sm wrap-anywhere whitespace-pre-wrap">
          {body}
        </p>
      </LinkForm>
    )
  return (
    <LinkForm
      title={<Trans>Reply to everyone</Trans>}
      description={
        <Trans>
          One reply, written once, goes to every open linked conversation, as you, on each conversation’s own channel.
        </Trans>
      }
      submit={<Trans>Review</Trans>}
      busy={false}
      ready={!!body.trim() && open > 0}
      error={undefined}
      onSubmit={() => setSure(true)}
      onClose={onClose}
    >
      <LinkField id="linked-reply" label={<Trans>Reply</Trans>}>
        <Textarea
          id="linked-reply"
          value={body}
          autoFocus
          className="max-h-64 min-h-32"
          placeholder={t`What do these customers need to know?`}
          onChange={(e) => setBody(e.target.value)}
        />
      </LinkField>
      <Field orientation="horizontal">
        <FieldLabel htmlFor="linked-close">
          <Trans>Close each conversation after replying</Trans>
        </FieldLabel>
        <Switch id="linked-close" checked={close} onCheckedChange={setClose} />
      </Field>
    </LinkForm>
  )
}
