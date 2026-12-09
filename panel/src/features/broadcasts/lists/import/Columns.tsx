import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { DataTable } from "@/components/DataTable"
import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { useRemapImport } from "@/features/broadcasts/importQueries"
import { Steps } from "@/features/broadcasts/lists/import/ImportState"
import { useImportText } from "@/features/broadcasts/lists/import/importText"
import {
  ATTRIBUTE_KEY,
  changeColumn,
  columnsOf,
  FIELDS,
  mappingOf,
  sameMapping,
  type Mapping,
} from "@/features/broadcasts/lists/import/mapping"
import { problemText } from "@/features/broadcasts/lists/import/constants"
import { ConstantFields } from "@/features/broadcasts/lists/import/ConstantFields"
import { ApiError, type ListImport, type ListImportConstant, type ListImportField } from "@/lib/api"

function ColumnField({
  id,
  header,
  samples,
  value,
  onChange,
}: {
  id: string
  header: string
  samples: string[]
  value: Mapping
  onChange: (patch: Partial<Mapping>) => void
}) {
  const { t } = useLingui()
  const text = useImportText()
  const bad = value.field === "attribute" && !ATTRIBUTE_KEY.test(value.attribute)
  return (
    <Field data-invalid={bad || undefined}>
      <FieldLabel htmlFor={id}>
        <span dir="auto">{header}</span>
      </FieldLabel>
      <PickSelect
        id={id}
        value={value.field}
        options={FIELDS.map((f) => [f, text.field[f]])}
        onChange={(f) => onChange({ field: f as ListImportField })}
      />
      {value.field === "attribute" && (
        <Input
          value={value.attribute}
          maxLength={64}
          placeholder={t`Attribute key, such as plan`}
          aria-label={t`Attribute key for ${header}`}
          aria-invalid={bad || undefined}
          onChange={(e) => onChange({ attribute: e.target.value })}
          dir="ltr"
        />
      )}
      <FieldDescription dir="auto">
        {samples.length > 0 ? samples.join(" · ") : <Trans>Empty in the first rows</Trans>}
      </FieldDescription>
    </Field>
  )
}

export function Columns({
  listId,
  imp,
  onNext,
  onCancel,
  cancelling,
}: {
  listId: string
  imp: ListImport
  onNext: () => void
  onCancel: () => void
  cancelling: boolean
}) {
  const { t } = useLingui()
  const text = useImportText()
  const guessed = mappingOf(imp)
  const [map, setMap] = useState(guessed)
  const remap = useRemapImport(listId, imp.id)
  const preview = imp.preview ?? []
  const oneEmail = map.filter((m) => m.field === "email").length === 1
  const badKeys = map.some((m) => m.field === "attribute" && !ATTRIBUTE_KEY.test(m.attribute))
  const [constants, setConstants] = useState<ListImportConstant[]>(imp.constants)
  const constantsOk = constants.every((c) => ATTRIBUTE_KEY.test(c.attribute) && c.value.trim() !== "")
  const changed = !sameMapping(map, guessed) || JSON.stringify(constants) !== JSON.stringify(imp.constants)
  const refused = remap.error instanceof ApiError && remap.error.code === "validation_failed" ? remap.error : null
  const header = (c: ListImport["columns"][number], i: number) => {
    const n = i + 1
    return c.header || t`Column ${n}`
  }
  return (
    <div className="flex flex-col gap-6">
      <Steps step={2} />
      <SettingsPart
        title={<Trans>What each column holds</Trans>}
        text={
          <Trans>
            The columns are guessed from the header row. One must be the e-mail address; name the others as contact
            fields or attributes, or skip them. Attributes only fill keys a contact does not have yet.
          </Trans>
        }
      >
        <FieldGroup className="max-w-160">
          {imp.columns.map((c, i) => (
            <ColumnField
              key={c.index}
              id={`import-column-${c.index}`}
              header={header(c, i)}
              samples={preview
                .map((row) => row[c.index] ?? "")
                .filter(Boolean)
                .slice(0, 3)}
              value={map[i]}
              onChange={(patch) => setMap((old) => changeColumn(old, i, patch))}
            />
          ))}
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
      </SettingsPart>
      <SettingsPart
        title={<Trans>The same value on every row</Trans>}
        text={
          <Trans>
            Add an attribute that is the same for everyone in the file, such as the event they signed up at. It only
            fills keys a contact does not have yet, and it is not consent.
          </Trans>
        }
      >
        <ConstantFields
          value={constants}
          columns={map}
          onChange={setConstants}
          problem={refused && problemText(refused)}
        />
      </SettingsPart>
      {preview.length > 0 && (
        <SettingsPart title={<Trans>First rows of the file</Trans>}>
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
        </SettingsPart>
      )}
      <ErrorAlert error={refused ? null : remap.error} />
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={remap.isPending || !oneEmail || badKeys || !constantsOk}
          onClick={() =>
            changed ? remap.mutate({ columns: columnsOf(imp, map), constants }, { onSuccess: onNext }) : onNext()
          }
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
