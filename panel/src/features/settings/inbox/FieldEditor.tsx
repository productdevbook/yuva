import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { CheckLine, ConfirmButton, EditorRow } from "@/components/SettingsBlocks"
import { useFieldTypeText } from "@/features/fields/value"
import { FieldPreview } from "@/features/settings/inbox/FieldPreview"
import { InboxScopeField } from "@/features/settings/inbox/InboxScope"
import { AreaField, PickField, TextField } from "@/features/settings/inputs"
import { useChange } from "@/features/settings/queries"
import { slugify } from "@/features/settings/slugify"
import { api, unwrap, type CustomField, type CustomFieldObject, type CustomFieldType } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

const KEY = /^[a-z][a-z0-9_]{0,39}$/
const TYPES: CustomFieldType[] = ["text", "number", "date", "select", "checkbox"]

function keyOf(name: string) {
  return slugify(name)
    .replaceAll("-", "_")
    .replace(/^[0-9_]+/, "")
    .slice(0, 40)
}

export function FieldEditor({
  field,
  object,
  position,
  fields,
  onClose,
}: {
  field?: CustomField
  object: CustomFieldObject
  position: number
  fields: CustomField[]
  onClose: () => void
}) {
  const { t } = useLingui()
  const types = useFieldTypeText()
  const { workspaceId: ws } = useSession()
  const [name, setName] = useState(field?.name ?? "")
  const [typed, setTyped] = useState(field?.key)
  const [type, setType] = useState<CustomFieldType>(field?.type ?? "text")
  const [options, setOptions] = useState((field?.options ?? []).join("\n"))
  const [required, setRequired] = useState(field?.required_on_close ?? false)
  const [inboxIds, setInboxIds] = useState(field?.inbox_ids ?? [])
  const key = typed ?? keyOf(name)
  const list = options
    .split("\n")
    .map((o) => o.trim())
    .filter(Boolean)
  const removed = field?.options.some((o) => !list.includes(o))
  const onClosing = object === "conversation"
  const save = useChange(
    (): Promise<unknown> =>
      field
        ? unwrap(
            api.PATCH("/v1/custom-fields/{customFieldId}", {
              params: { path: { customFieldId: field.id } },
              body: {
                name: name.trim(),
                ...(type === "select" ? { options: list } : {}),
                ...(onClosing ? { required_on_close: required, inbox_ids: inboxIds } : {}),
              },
            })
          )
        : unwrap(
            api.POST("/v1/custom-fields", {
              body: {
                object,
                key,
                name: name.trim(),
                type,
                ...(type === "select" ? { options: list } : {}),
                required_on_close: onClosing && required,
                ...(onClosing ? { inbox_ids: inboxIds } : {}),
                position,
              },
            })
          ),
    keys.customFields(ws)
  )
  const remove = useChange(
    () =>
      unwrap(api.DELETE("/v1/custom-fields/{customFieldId}", { params: { path: { customFieldId: field?.id ?? "" } } })),
    keys.customFields(ws)
  )
  const changed =
    !field ||
    name.trim() !== field.name ||
    (type === "select" && list.join("\n") !== field.options.join("\n")) ||
    (onClosing && required !== field.required_on_close) ||
    (onClosing && inboxIds.join() !== field.inbox_ids.join())
  const optionsOk = type !== "select" || (list.length >= 1 && list.length <= 100 && new Set(list).size === list.length)
  return (
    <EditorRow
      label={
        field ? (
          <span className="font-medium">{field.name}</span>
        ) : (
          <span className="font-medium">
            <Trans>New field</Trans>
          </span>
        )
      }
      note={
        object === "conversation" ? (
          <Trans>At most 50 fields. A deleted field's values are cleared from every conversation.</Trans>
        ) : (
          <Trans>At most 50 fields. Contacts keep a deleted field's values as plain attributes.</Trans>
        )
      }
      changed={changed}
      ready={changed && !!name.trim() && (!!field || KEY.test(key)) && optionsOk}
      saving={save.isPending}
      error={save.error}
      submit={field ? undefined : <Trans>Create field</Trans>}
      onCancel={onClose}
      onSave={() => save.mutate(undefined, { onSuccess: onClose })}
      preview={onClosing && <FieldPreview fields={fields} field={{ id: field?.id, name, type, inboxIds }} />}
      remove={
        field && (
          <ConfirmButton
            variant="ghost"
            title={t`Delete the field ${field.name}?`}
            description={
              object === "conversation" ? (
                <Trans>Its values are cleared from every conversation, in the background. This cannot be undone.</Trans>
              ) : (
                <Trans>
                  Contacts keep the values they hold; they show as plain attributes instead of a typed field.
                </Trans>
              )
            }
            confirm={<Trans>Delete</Trans>}
            run={() => remove.mutateAsync()}
          >
            <Trans>Delete…</Trans>
          </ConfirmButton>
        )
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id={`${object}-field-name`}
          label={<Trans>Name</Trans>}
          autoFocus
          maxLength={100}
          value={name}
          placeholder={t`Order number`}
          hint={<Trans>What the team sees.</Trans>}
          onChange={setName}
        />
        <TextField
          id={`${object}-field-key`}
          label={<Trans>Key</Trans>}
          dir="ltr"
          className="font-mono"
          disabled={!!field}
          maxLength={40}
          value={key}
          onChange={setTyped}
          hint={
            field ? (
              <Trans>The key and the type cannot change after creation.</Trans>
            ) : (
              <Trans>Where the API stores the value. Lowercase letters, digits and underscores.</Trans>
            )
          }
        />
        <PickField
          id={`${object}-field-type`}
          label={<Trans>Type</Trans>}
          value={type}
          disabled={!!field}
          hint={!field && <Trans>The key and the type cannot change later.</Trans>}
          options={TYPES.map((x) => [x, types[x]] as const)}
          onChange={setType}
        />
        {type === "select" && (
          <AreaField
            id={`${object}-field-options`}
            label={<Trans>Options</Trans>}
            rows={4}
            value={options}
            placeholder={t`Refund`}
            onChange={setOptions}
            hint={
              removed ? (
                <span className="text-warn">
                  <Trans>
                    Removed options are cleared from every conversation that holds them. This runs in the background.
                  </Trans>
                </span>
              ) : (
                <Trans>One per line, all different, at most 100.</Trans>
              )
            }
          />
        )}
      </div>
      {onClosing && (
        <InboxScopeField
          id={`${object}-field-inboxes`}
          value={inboxIds}
          onChange={setInboxIds}
          hint={
            <Trans>
              The field shows, and blocks closing, only in these inboxes' conversations; left empty, in all of them.
            </Trans>
          }
        />
      )}
      {onClosing && (
        <CheckLine
          id={`${object}-field-required`}
          title={<Trans>Required to close</Trans>}
          hint={<Trans>A conversation cannot be closed until this field has a value. Spam is exempt.</Trans>}
          checked={required}
          onChange={setRequired}
        />
      )}
    </EditorRow>
  )
}
