import { Trans, useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { useReply } from "@/features/discussions/queries"
import { useAuthorName } from "@/features/discussions/text"
import type { Discussion, DiscussionPost } from "@/lib/api"
import { mod } from "@/lib/shortcuts"
import { toast } from "@/lib/toast"

export function Composer({
  d,
  to,
  onClear,
  input,
}: {
  d: Discussion
  to: DiscussionPost | null
  onClear: () => void
  input: React.Ref<HTMLTextAreaElement>
}) {
  const { t } = useLingui()
  const reply = useReply(d.id)
  const nameOf = useAuthorName()
  const [body, setBody] = useState("")
  const ready = !!body.trim() && !reply.isPending
  const send = () => {
    if (!ready) return
    reply.mutate(
      { body: body.trim(), parent_post_id: to?.id },
      {
        onSuccess: () => {
          setBody("")
          onClear()
          toast(t`Reply posted`)
        },
      }
    )
  }
  const name = to ? nameOf(to.author) : ""
  return (
    <section aria-label={t`Reply`} className="flex flex-col gap-2">
      <InputGroup>
        {to && (
          <InputGroupAddon align="block-start">
            <Trans>Replying to {name}</Trans>
            <InputGroupButton size="icon-xs" aria-label={t`Reply to the discussion instead`} onClick={onClear}>
              <XIcon />
            </InputGroupButton>
          </InputGroupAddon>
        )}
        <InputGroupTextarea
          ref={input}
          value={body}
          rows={3}
          maxLength={20000}
          className="max-h-80"
          aria-label={t`Reply`}
          placeholder={t`Write a public reply. Markdown works.`}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              send()
            } else if (e.key === "Escape") e.currentTarget.blur()
          }}
        />
        <InputGroupAddon align="block-end">
          <span className="text-xs">
            {d.locked ? (
              <Trans>Locked: readers can no longer write here. You still can.</Trans>
            ) : (
              <Trans>Published at once and sent to the followers.</Trans>
            )}
          </span>
          <Button size="sm" className="ms-auto" disabled={!ready} title={`${t`Reply`} (${mod}↵)`} onClick={send}>
            {reply.isPending && <Spinner data-icon="inline-start" />}
            <Trans>Reply</Trans>
          </Button>
        </InputGroupAddon>
      </InputGroup>
      <ErrorAlert error={reply.error} />
    </section>
  )
}
