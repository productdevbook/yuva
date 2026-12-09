import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { DataTable } from "@/components/DataTable"
import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { useImportText } from "@/features/broadcasts/lists/import/importText"
import {
  ATTRIBUTE_KEY,
  changeColumn,
  columnsOf,
  FIELDS,
  mappingOf,
  sameMapping,
} from "@/features/broadcasts/lists/import/mapping"
import { useRemapContactImport } from "@/features/contact/import/importQueries"
import type { ListImport, ListImportField } from "@/lib/api"

const CONTACT_FIELDS = FIELDS.filter((f) => f !== "external_id")

export function ContactColumns({
  imp,
  onNext,
  onCancel,
  cancelling,
}: {
  imp: ListImport
  onNext: () => void
  onCancel: () => void
  cancelling: boolean
}) {
  const { t } = useLingui()
  const text = useImportText()
  const guessed = mappingOf(imp).map((m) => (m.field === "external_id" ? { ...m, field: "skip" as const } : m))
  const [map, setMap] = useState(guessed)
  const remap = useRemapContactImport(imp.id)
  const preview = imp.preview ?? []
  const oneEmail = map.filter((m) => m.field === "email").length === 1
  const badKeys = map.some((m) => m.field === "attribute" && !ATTRIBUTE_KEY.test(m.attribute))
  const changed = !sameMapping(map, mappingOf(imp))
  const header = (c: ListImport["columns"][number], i: number) => {
    const n = i + 1
    return c.header || t`Column ${n}`
  }
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <h2 className="font-medium">
          <Trans>What each column holds</Trans>
        </h2>
        <p className="max-w-160 text-sm text-muted-foreground">
          <Trans>
            The columns are guessed from the header row. One must be the e-mail address; name the others as contact
            fields or attributes, or skip them. Attributes only fill keys a contact does not have yet.
          </Trans>
        </p>
        <FieldGroup className="max-w-160">
          {imp.columns.map((c, i) => {
            const name = header(c, i)
            const value = map[i]
            const bad = value.field === "attribute" && !ATTRIBUTE_KEY.test(value.attribute)
            const samples = preview
              .map((row) => row[c.index] ?? "")
              .filter(Boolean)
              .slice(0, 3)
            return (
              <Field key={c.index} data-invalid={bad || undefined}>
                <FieldLabel htmlFor={`contact-import-${c.index}`}>
                  <span dir="auto">{name}</span>
                </FieldLabel>
                <PickSelect
                  id={`contact-import-${c.index}`}
                  value={value.field}
                  options={CONTACT_FIELDS.map((f) => [f, text.field[f]])}
                  onChange={(f) => setMap((old) => changeColumn(old, i, { field: f as ListImportField }))}
                />
                {value.field === "attribute" && (
                  <Input
                    value={value.attribute}
                    maxLength={64}
                    placeholder={t`Attribute key, such as plan`}
                    aria-label={t`Attribute key for ${name}`}
                    aria-invalid={bad || undefined}
                    onChange={(e) => setMap((old) => changeColumn(old, i, { attribute: e.target.value }))}
                    dir="ltr"
                  />
                )}
                <FieldDescription dir="auto">
                  {samples.length > 0 ? samples.join(" · ") : <Trans>Empty in the first rows</Trans>}
                </FieldDescription>
              </Field>
            )
          })}
          {!oneEmail && (
            <FieldError>
              <Trans>Pick the column that holds the e-mail addresses.</Trans>
            </FieldError>
          )}
          {badKeys && (
            <FieldError>
              <Trans>Attribute keys use letters, digits, dots, dashes and underscores, at most 64.</Trans>
            </FieldError>
          )}
        </FieldGroup>
      </section>
      {preview.length > 0 && (
        <DataTable
          label={t`First rows of the file`}
          rows={preview.slice(0, 8)}
          rowKey={(_, i) => String(i)}
          columns={imp.columns.map((c, i) => ({
            key: String(c.index),
            text: true,
            head: `${header(c, i)} · ${text.field[map[i].field]}`,
            cell: (row: string[]) => row[c.index] ?? "",
          }))}
        />
      )}
      <ErrorAlert error={remap.error} />
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={remap.isPending || !oneEmail || badKeys}
          onClick={() => (changed ? remap.mutate(columnsOf(imp, map), { onSuccess: onNext }) : onNext())}
        >
          {remap.isPending && <Spinner data-icon="inline-start" />}
          {changed ? <Trans>Check again with these columns</Trans> : <Trans>Continue</Trans>}
        </Button>
        <Button variant="outline" onClick={onCancel} disabled={cancelling}>
          <Trans>Cancel import</Trans>
        </Button>
      </div>
    </div>
  )
}
