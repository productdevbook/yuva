import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { PickSelect } from "@/components/PickSelect"
import { SubmitRow } from "@/components/SubmitRow"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useContactViewMutations } from "@/features/contact/peopleQueries"
import { ApiError, type SavedView, type SavedViewFilters, type SavedViewVisibility } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useMyTeams } from "@/lib/workspace"

export function SaveViewDialog({
  filters,
  onClose,
  onDone,
}: {
  filters: SavedViewFilters
  onClose: () => void
  onDone: (view: SavedView) => void
}) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const myTeams = useMyTeams()
  const { create } = useContactViewMutations()
  const [name, setName] = useState("")
  const [scope, setScope] = useState("personal")
  const refused = create.error instanceof ApiError && create.error.field ? create.error : null
  const field = refused?.field ?? ""
  const detail = refused?.detail ?? ""
  const options: [string, string][] = [
    ["personal", t`Only me`],
    ["workspace", t`Everyone`],
    ...myTeams.map((x): [string, string] => [x.id, x.name]),
  ]
  const submit = () => {
    const visibility: SavedViewVisibility = scope === "personal" || scope === "workspace" ? scope : "team"
    create.mutate(
      { visibility, name: name.trim(), filters, team_id: visibility === "team" ? scope : undefined },
      { onSuccess: onDone }
    )
  }
  return (
    <PanelDialog
      title={<Trans>Save this filter</Trans>}
      description={
        <Trans>
          Saves the people list as it is now: its tab, search, order and attribute filters. Blocked and undeliverable
          are not saved.
        </Trans>
      }
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <FieldGroup>
          <Field data-invalid={field === "name" || undefined}>
            <FieldLabel htmlFor="people-view-name">
              <Trans>Name</Trans>
            </FieldLabel>
            <Input
              id="people-view-name"
              required
              autoFocus
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={field === "name" || undefined}
            />
            {field === "name" && <FieldError>{detail}</FieldError>}
          </Field>
          {canManage && (
            <Field>
              <FieldLabel htmlFor="people-view-scope">
                <Trans>Visible to</Trans>
              </FieldLabel>
              <PickSelect id="people-view-scope" value={scope} options={options} onChange={setScope} />
              <FieldDescription>
                <Trans>The view appears in their People menu.</Trans>
              </FieldDescription>
            </Field>
          )}
        </FieldGroup>
        {field !== "name" && (
          <ErrorAlert error={refused ? t`The ${field} filter was refused. ${detail}`.trim() : create.error} />
        )}
        <SubmitRow submit={<Trans>Save</Trans>} ready={!!name.trim()} busy={create.isPending} onCancel={onClose} />
      </form>
    </PanelDialog>
  )
}
