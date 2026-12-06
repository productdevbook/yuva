import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { PickSelect } from "@/components/PickSelect"
import { SubmitRow } from "@/components/SubmitRow"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useViewMutations } from "@/features/inbox/views/queries"
import { ApiError, type SavedView, type SavedViewFilters, type SavedViewVisibility } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useMyTeams } from "@/lib/workspace"

export function ViewDialog({
  view,
  filters,
  onClose,
  onDone,
}: {
  view?: SavedView
  filters: SavedViewFilters
  onClose: () => void
  onDone: (view: SavedView) => void
}) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const myTeams = useMyTeams()
  const { create, update } = useViewMutations()
  const [name, setName] = useState(view?.name ?? "")
  const [scope, setScope] = useState("personal")
  const [replace, setReplace] = useState(false)
  const error = create.error ?? update.error
  const refused = error instanceof ApiError && error.field ? error : null
  const field = refused?.field ?? ""
  const detail = refused?.detail ?? ""
  const options: [string, string][] = [
    ["personal", t`Only me`],
    ["workspace", t`Everyone`],
    ...myTeams.map((x): [string, string] => [x.id, x.name]),
  ]
  const submit = () => {
    if (view)
      return update.mutate(
        { id: view.id, body: { name: name.trim(), ...(replace ? { filters } : {}) } },
        { onSuccess: onDone }
      )
    const visibility: SavedViewVisibility = scope === "personal" || scope === "workspace" ? scope : "team"
    create.mutate(
      { visibility, name: name.trim(), filters, team_id: visibility === "team" ? scope : undefined },
      { onSuccess: onDone }
    )
  }
  return (
    <PanelDialog
      title={view ? <Trans>Edit view</Trans> : <Trans>Save as view</Trans>}
      description={!view && <Trans>Saves the list as it is now: its tab, filters, search and order.</Trans>}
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
            <FieldLabel htmlFor="view-name">
              <Trans>Name</Trans>
            </FieldLabel>
            <Input
              id="view-name"
              required
              autoFocus
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={field === "name" || undefined}
            />
            {field === "name" && <FieldError>{detail}</FieldError>}
          </Field>
          {view ? (
            <Field orientation="horizontal">
              <Checkbox id="view-replace" checked={replace} onCheckedChange={(on) => setReplace(on === true)} />
              <FieldLabel htmlFor="view-replace">
                <Trans>Use the current list</Trans>
              </FieldLabel>
            </Field>
          ) : (
            canManage && (
              <Field>
                <FieldLabel htmlFor="view-scope">
                  <Trans>Visible to</Trans>
                </FieldLabel>
                <PickSelect id="view-scope" value={scope} options={options} onChange={setScope} />
                <FieldDescription>
                  <Trans>The view appears in their inbox menu.</Trans>
                </FieldDescription>
              </Field>
            )
          )}
        </FieldGroup>
        {field !== "name" && (
          <ErrorAlert error={refused ? t`The ${field} filter was refused. ${detail}`.trim() : error} />
        )}
        <SubmitRow
          submit={<Trans>Save</Trans>}
          ready={!!name.trim()}
          busy={create.isPending || update.isPending}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
