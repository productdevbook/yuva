import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { DraftFacts } from "@/features/conversation/ai/AiFacts"
import { useAuthorName, type ThreadContext } from "@/features/conversation/messages/context"
import { Formatted, isFormatted } from "@/features/conversation/messages/Formatted"
import { Files } from "@/features/conversation/messages/Files"
import { Said } from "@/features/conversation/messages/Said"
import { useDraftActions } from "@/features/conversation/queries"
import type { Message } from "@/lib/api"
import { mod } from "@/lib/shortcuts"

export function Draft({ m, ctx }: { m: Message; ctx: ThreadContext }) {
  const { t } = useLingui()
  const author = useAuthorName(m, ctx)
  const { send, save, discard } = useDraftActions()
  const [body, setBody] = useState<string | null>(null)
  const busy = send.isPending || save.isPending || discard.isPending
  const submit = () => {
    if (body?.trim()) save.mutate({ m, body }, { onSuccess: () => setBody(null) })
  }
  return (
    <Said
      id={m.id}
      team
      tint="draft"
      who={<Trans>Draft by {author}</Trans>}
      text={body === null && (isFormatted(m) ? <Formatted m={m} /> : m.body)}
      footer={m.draft_to_address && `${t`To`} ${m.draft_to_address}`}
    >
      {body !== null && (
        <Textarea
          autoFocus
          name="draft-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit()
            else if (e.key === "Escape") setBody(null)
            else return
            e.preventDefault()
          }}
          aria-label={t`Draft text`}
        />
      )}
      <Files items={m.attachments} />
      <DraftFacts m={m} />
      <div data-slot="draft-actions" className="flex gap-2">
        {body === null ? (
          <>
            <Button variant="ghost" size="sm" onClick={() => discard.mutate(m)} disabled={busy}>
              <Trans>Discard</Trans>
            </Button>
            <Button variant="outline" size="sm" onClick={() => setBody(m.body)} disabled={busy}>
              <Trans>Edit</Trans>
            </Button>
            <Button size="sm" onClick={() => send.mutate(m)} disabled={busy}>
              <Trans>Send</Trans>
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" size="sm" onClick={() => setBody(null)}>
              <Trans>Cancel</Trans>
            </Button>
            <Button size="sm" onClick={submit} disabled={busy || !body.trim()} title={`${mod}↵`}>
              <Trans>Save draft</Trans>
            </Button>
          </>
        )}
      </div>
      <ErrorAlert error={send.error ?? save.error ?? discard.error} />
    </Said>
  )
}
