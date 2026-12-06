import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorLine } from "@/components/common/ErrorLine"
import { mod } from "@/components/common/shortcuts"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Attachments } from "@/features/conversation/messages/Attachments"
import { useAuthorName, type ThreadContext } from "@/features/conversation/messages/context"
import { textClass } from "@/features/conversation/messages/parts"
import { useDraftActions } from "@/features/conversation/queries"
import type { Message } from "@/lib/api"
import { cn } from "@/lib/utils"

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
    <article className="min-w-0 py-4" data-testid="draft" data-message-id={m.id}>
      <p className="m-0 text-caption text-muted-foreground">
        <Trans>Draft by {author}</Trans>
      </p>
      {body === null ? (
        <p className={cn("m-0 text-fg2", textClass)} dir="auto">
          {m.body}
        </p>
      ) : (
        <Textarea
          variant="reading"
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
          className="mt-1 min-h-28"
          data-testid="draft-editor"
        />
      )}
      <div className="mt-2 empty:hidden">
        <Attachments items={m.attachments} />
      </div>
      <div className="mt-2 flex gap-1" data-testid="draft-actions">
        {body === null ? (
          <>
            <Button
              variant="line"
              size="bar-tall"
              onClick={() => send.mutate(m)}
              disabled={busy}
              data-testid="draft-send"
            >
              <Trans>Send</Trans>
            </Button>
            <Button
              variant="plain"
              size="bar-tall"
              onClick={() => setBody(m.body)}
              disabled={busy}
              data-testid="draft-edit"
            >
              <Trans>Edit</Trans>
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
          </>
        ) : (
          <>
            <Button
              variant="line"
              size="bar-tall"
              onClick={submit}
              disabled={busy || !body.trim()}
              title={`${mod}↵`}
              data-testid="draft-save"
            >
              <Trans>Save draft</Trans>
            </Button>
            <Button variant="plain" size="bar-tall" onClick={() => setBody(null)}>
              <Trans>Cancel</Trans>
            </Button>
          </>
        )}
      </div>
      <ErrorLine error={send.error ?? save.error ?? discard.error} className="text-caption" />
    </article>
  )
}
