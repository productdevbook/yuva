import { Trans } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { useUnsaved } from "@/lib/unsaved"

export function SaveForm({
  changed,
  ready = true,
  saving,
  error,
  onSave,
  children,
}: {
  changed: boolean
  ready?: boolean
  saving: boolean
  error: unknown
  onSave: () => void
  children: React.ReactNode
}) {
  useUnsaved(changed)
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        onSave()
      }}
    >
      <FieldGroup>{children}</FieldGroup>
      <ErrorAlert error={error} />
      {changed && (
        <Button type="submit" className="self-start" disabled={!ready || saving}>
          {saving && <Spinner data-icon="inline-start" />}
          <Trans>Save</Trans>
        </Button>
      )}
    </form>
  )
}
