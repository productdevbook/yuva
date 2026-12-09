import { Trans, useLingui } from "@lingui/react/macro"
import { LockIcon } from "lucide-react"
import { useState } from "react"

import { AddressInput } from "@/components/AddressInput"
import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { DialogFooter } from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { useForward } from "@/features/conversation/queries"
import { ApiError, type Conversation, type Message } from "@/lib/api"
import { formatBytes } from "@/lib/format"
import { toast } from "@/lib/toast"

const MAX_TO = 10

const forwardable = (m: Message) => m.kind === "message" && !m.draft && !m.redacted_at

function useForwardError(error: unknown) {
  const { t } = useLingui()
  if (!(error instanceof ApiError)) return error
  const address = /^to: (\S+)/.exec(error.detail ?? "")?.[1]?.toLowerCase()
  if (address && error.code === "email_undeliverable")
    return t`${address} bounced or complained before. Remove it here, or clear it on the contact to forward there.`
  if (address && error.code === "validation_failed")
    return t`${address} cannot be a recipient. It may be the conversation's contact, an address already copied on it, an address of this server, or not valid.`
  return error
}

export function ForwardDialog({
  c,
  messageId,
  messages,
  onClose,
}: {
  c: Conversation
  messageId?: string
  messages: Message[]
  onClose: () => void
}) {
  const { t, i18n } = useLingui()
  const forward = useForward(c.id)
  const error = useForwardError(forward.error)
  const [to, setTo] = useState<string[]>([])
  const [note, setNote] = useState("")
  const [attachments, setAttachments] = useState(true)
  const target = messages.find((m) => m.id === messageId && forwardable(m))
  const files = (target ? [target] : messages.filter(forwardable).slice(-100)).flatMap((m) => m.attachments)
  const size = formatBytes(
    files.reduce((sum, a) => sum + a.size, 0),
    i18n.locale
  )
  const ready = to.length > 0 && !forward.isPending
  const submit = (draft: boolean) => {
    if (!ready) return
    forward.mutate(
      { to, message_id: target?.id, note: note.trim() || undefined, attachments, draft: draft || undefined },
      {
        onSuccess: () => {
          toast(draft ? t`Forward saved as a draft` : t`Forwarded by e-mail`)
          onClose()
        },
      }
    )
  }
  return (
    <PanelDialog
      title={target ? <Trans>Forward this message</Trans> : <Trans>Forward the conversation</Trans>}
      description={<Trans>The contact does not see the forward or the answers; only your team does.</Trans>}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault()
          submit(false)
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return
          e.preventDefault()
          submit(false)
        }}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="forward-to">
              <Trans>To</Trans>
            </FieldLabel>
            <AddressInput id="forward-to" label={t`To`} value={to} onChange={setTo} max={MAX_TO} autoFocus />
          </Field>
          <Field>
            <FieldLabel htmlFor="forward-note">
              <Trans>Note (optional)</Trans>
            </FieldLabel>
            <Textarea
              id="forward-note"
              maxLength={20000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="max-h-56"
            />
          </Field>
          {files.length > 0 && (
            <Field orientation="horizontal">
              <Checkbox
                id="forward-files"
                checked={attachments}
                onCheckedChange={(on) => setAttachments(on === true)}
              />
              <FieldLabel htmlFor="forward-files">
                <Trans>Include attachments</Trans> ({size})
              </FieldLabel>
            </Field>
          )}
        </FieldGroup>
        <p className="flex items-start gap-2 rounded-md border bg-band px-3 py-2 text-[13px] text-muted-foreground">
          <LockIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <Trans>Internal notes, drafts, labels and assignees are never forwarded.</Trans>
        </p>
        <ErrorAlert error={error} />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            <Trans>Cancel</Trans>
          </Button>
          <Button type="button" variant="outline" disabled={!ready} onClick={() => submit(true)}>
            <Trans>Save draft</Trans>
          </Button>
          <Button type="submit" disabled={!ready}>
            <Trans>Send</Trans>
          </Button>
        </DialogFooter>
      </form>
    </PanelDialog>
  )
}
