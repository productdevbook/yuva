import { Trans, useLingui } from "@lingui/react/macro"
import { useRouter } from "@hamur/adapter-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { useSplit } from "@/features/conversation/queries"
import { inboxHref } from "@/features/inbox/address"
import { useQueryString } from "@/hooks/use-query"
import { ApiError, type Conversation, type Message } from "@/lib/api"
import { formatWhen } from "@/lib/format"

function useSplitError(error: unknown) {
  const { t } = useLingui()
  if (!(error instanceof ApiError)) return error
  const refused = t`This message cannot start a new conversation: it was removed, or the conversation is feedback, spam or in the Trash.`
  const texts: Record<string, string> = {
    split_nothing_left: t`Nothing would stay in this conversation. Choose a later message.`,
    split_not_from_contact: refused,
    not_splittable: refused,
  }
  return texts[error.code ?? ""] ?? error
}

export function SplitDialog({ c, m, onClose }: { c: Conversation; m: Message; onClose: () => void }) {
  const { t, i18n } = useLingui()
  const { navigate } = useRouter()
  const search = useQueryString()
  const split = useSplit(c.id)
  const error = useSplitError(split.error)
  const [later, setLater] = useState(false)
  const [subject, setSubject] = useState("")
  const when = formatWhen(m.created_at, i18n.locale)
  const text = m.body.trim() || m.attachments.map((a) => a.filename).join(", ")
  return (
    <PanelDialog
      title={<Trans>Split into a new conversation</Trans>}
      description={
        <Trans>The message moves to a new, open conversation with the same person. Only a merge brings it back.</Trans>
      }
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (split.isPending) return
          split.mutate(
            { message_id: m.id, include_later: later, subject: subject.trim() || undefined },
            {
              onSuccess: (created) => {
                onClose()
                void navigate(inboxHref(search, {}, created.id))
              },
            }
          )
        }}
      >
        <blockquote className="flex min-w-0 flex-col gap-0.5 rounded-md border bg-band px-3 py-2 text-sm">
          <span className="line-clamp-3 whitespace-pre-wrap [overflow-wrap:anywhere]" dir="auto">
            {text}
          </span>
          <span className="text-xs text-muted-foreground">{when}</span>
        </blockquote>
        <FieldGroup>
          <RadioGroup
            aria-label={t`Split into a new conversation`}
            value={later ? "later" : "one"}
            onValueChange={(v) => setLater(v === "later")}
            className="gap-3"
          >
            <div className="flex items-start gap-2.5">
              <RadioGroupItem id="split-one" value="one" className="mt-0.5" />
              <Label htmlFor="split-one" className="font-normal">
                <Trans>Only this message</Trans>
              </Label>
            </div>
            <div className="flex items-start gap-2.5">
              <RadioGroupItem id="split-later" value="later" className="mt-0.5" />
              <Label htmlFor="split-later" className="font-normal">
                <Trans>This message and everything after it</Trans>
              </Label>
            </div>
          </RadioGroup>
          <Field>
            <FieldLabel htmlFor="split-subject">
              <Trans>Subject (optional)</Trans>
            </FieldLabel>
            <Input
              id="split-subject"
              dir="auto"
              maxLength={500}
              value={subject}
              placeholder={m.email?.subject || c.subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </Field>
        </FieldGroup>
        <ErrorAlert error={error} />
        <SubmitRow submit={<Trans>Split</Trans>} busy={split.isPending} onCancel={onClose} />
      </form>
    </PanelDialog>
  )
}
