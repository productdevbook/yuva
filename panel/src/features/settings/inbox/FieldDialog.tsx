import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import type { Removal } from "@/components/RemoveButton"
import { useFieldTypeText } from "@/features/fields/value"
import { LinkForm } from "@/features/linking/LinkForm"
import { AreaField, PickField, SwitchField, TextField } from "@/features/settings/inputs"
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

export function FieldDialog({
  field,
  object,
  position,
  remove,
  onClose,
}: {
  field?: CustomField
  remove?: Removal
  object: CustomFieldObject
  position: number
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
                ...(onClosing ? { required_on_close: required } : {}),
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
                position,
              },
            })
          ),
    keys.customFields(ws)
  )
  const optionsOk = type !== "select" || (list.length >= 1 && list.length <= 100 && new Set(list).size === list.length)
  return (
    <LinkForm
      title={field ? <Trans>Edit field</Trans> : <Trans>New field</Trans>}
      submit={field ? <Trans>Save</Trans> : <Trans>Create field</Trans>}
      busy={save.isPending}
      ready={!!name.trim() && (!!field || KEY.test(key)) && optionsOk}
      error={save.error}
      onSubmit={() => save.mutate(undefined, { onSuccess: onClose })}
      remove={remove && field && { ...remove, id: field.id }}
      onClose={onClose}
    >
      <TextField
        id="field-name"
        label={<Trans>Name</Trans>}
        autoFocus
        maxLength={100}
        value={name}
        placeholder={t`Order number`}
        hint={<Trans>What the team sees.</Trans>}
        onChange={setName}
      />
      <TextField
        id="field-key"
        label={<Trans>Key</Trans>}
        dir="ltr"
        disabled={!!field}
        maxLength={40}
        value={key}
        onChange={setTyped}
        hint={
          field ? (
            <Trans>The key, the object and the type cannot change after creation.</Trans>
          ) : (
            <Trans>Where the API stores the value. Lowercase letters, digits and underscores; it cannot change.</Trans>
          )
        }
      />
      <PickField
        id="field-type"
        label={<Trans>Type</Trans>}
        value={type}
        disabled={!!field}
        options={TYPES.map((x) => [x, types[x]] as const)}
        onChange={setType}
      />
      {type === "select" && (
        <AreaField
          id="field-options"
          label={<Trans>Options</Trans>}
          rows={5}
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
      {onClosing && (
        <SwitchField
          id="field-required"
          label={<Trans>Required to close</Trans>}
          hint={<Trans>A conversation cannot be closed until this field has a value. Spam is exempt.</Trans>}
          checked={required}
          onChange={setRequired}
        />
      )}
    </LinkForm>
  )
}
