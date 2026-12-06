import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { PickSelect } from "@/components/PickSelect"
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { useComponentMutations, useGroupMutations } from "@/features/status/queries"
import type { StatusComponent, StatusComponentGroup } from "@/lib/api"

const NONE = "none"

export type ComponentDraft =
  | { kind: "component"; edit?: StatusComponent; groupId?: string }
  | { kind: "group"; edit?: StatusComponentGroup }

export function GroupForm({
  pageId,
  edit,
  position,
  onClose,
}: {
  pageId: string
  edit?: StatusComponentGroup
  position: number
  onClose: () => void
}) {
  const m = useGroupMutations(pageId)
  const [typed, setName] = useState(edit?.name ?? "")
  const name = typed.trim()
  return (
    <LinkForm
      title={edit ? <Trans>Rename group</Trans> : <Trans>Add group</Trans>}
      submit={edit ? <Trans>Save</Trans> : <Trans>Add group</Trans>}
      busy={m.create.isPending || m.update.isPending}
      ready={!!name}
      error={m.create.error ?? m.update.error}
      onSubmit={() =>
        edit
          ? m.update.mutate({ id: edit.id, name }, { onSuccess: onClose })
          : m.create.mutate({ name, position }, { onSuccess: onClose })
      }
      onClose={onClose}
    >
      <LinkField id="group-name" label={<Trans>Name</Trans>}>
        <Input id="group-name" maxLength={100} value={typed} onChange={(e) => setName(e.target.value)} />
      </LinkField>
    </LinkForm>
  )
}

export function ComponentForm({
  pageId,
  groups,
  edit,
  groupId,
  onClose,
}: {
  pageId: string
  groups: StatusComponentGroup[]
  edit?: StatusComponent
  groupId?: string
  onClose: () => void
}) {
  const { t } = useLingui()
  const m = useComponentMutations(pageId)
  const [name, setName] = useState(edit?.name ?? "")
  const [description, setDescription] = useState(edit?.description ?? "")
  const [group, setGroup] = useState(edit?.group_id ?? groupId ?? NONE)
  const [hidden, setHidden] = useState(edit?.hidden ?? false)
  const submit = () => {
    const body = { name: name.trim(), description: description.trim(), hidden }
    const group_id = group === NONE ? null : group
    if (edit) m.update.mutate({ id: edit.id, ...body, group_id }, { onSuccess: onClose })
    else m.create.mutate({ ...body, group_id: group_id ?? undefined }, { onSuccess: onClose })
  }
  return (
    <LinkForm
      title={edit ? <Trans>Edit component</Trans> : <Trans>Add component</Trans>}
      description={!edit && <Trans>A part of your product customers depend on.</Trans>}
      submit={edit ? <Trans>Save</Trans> : <Trans>Add component</Trans>}
      busy={m.create.isPending || m.update.isPending}
      ready={!!name.trim()}
      error={m.create.error ?? m.update.error}
      onSubmit={submit}
      onClose={onClose}
    >
      <LinkField id="component-name" label={<Trans>Name</Trans>}>
        <Input
          id="component-name"
          maxLength={100}
          placeholder={t`API`}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </LinkField>
      <LinkField
        id="component-description"
        label={<Trans>Description</Trans>}
        hint={<Trans>Optional. Shown on the public page.</Trans>}
      >
        <Input
          id="component-description"
          maxLength={500}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </LinkField>
      {groups.length > 0 && (
        <LinkField id="component-group" label={<Trans>Group</Trans>}>
          <PickSelect
            id="component-group"
            value={group}
            options={[[NONE, t`No group`], ...groups.map((g): [string, string] => [g.id, g.name])]}
            onChange={setGroup}
          />
        </LinkField>
      )}
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor="component-hidden">
            <Trans>Hidden</Trans>
          </FieldLabel>
          <FieldDescription>
            <Trans>Left off the public page and its overall state.</Trans>
          </FieldDescription>
        </FieldContent>
        <Switch id="component-hidden" checked={hidden} onCheckedChange={setHidden} />
      </Field>
    </LinkForm>
  )
}
