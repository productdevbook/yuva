import { Trans, useLingui } from "@lingui/react/macro"

import { PickSelect } from "@/components/PickSelect"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import type { BroadcastSignoff } from "@/lib/api"

const ANYONE = "anyone"

export function RequestFields({
  signoff,
  note,
  reviewer,
  onNote,
  onReviewer,
}: {
  signoff: BroadcastSignoff | undefined
  note: string
  reviewer: string
  onNote: (v: string) => void
  onReviewer: (v: string) => void
}) {
  const { t } = useLingui()
  const eligible = signoff?.eligible ?? []
  return (
    <>
      <Field>
        <FieldLabel htmlFor="signoff-reviewer">
          <Trans>Who should approve it</Trans>
        </FieldLabel>
        <PickSelect
          id="signoff-reviewer"
          value={reviewer}
          options={[[ANYONE, t`Any owner or admin`], ...eligible.map((m): [string, string] => [m.id, m.name])]}
          onChange={onReviewer}
        />
        <FieldDescription>
          <Trans>They get a notification. The one who approves it schedules it.</Trans>
        </FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="signoff-note">
          <Trans>Note for the reviewer</Trans>
        </FieldLabel>
        <Textarea
          id="signoff-note"
          value={note}
          maxLength={1000}
          onChange={(e) => onNote(e.target.value)}
          placeholder={t`What should they look at?`}
        />
      </Field>
    </>
  )
}

export { ANYONE }
