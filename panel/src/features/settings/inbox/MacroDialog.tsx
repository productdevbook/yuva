import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import type { Removal } from "@/components/RemoveButton"
import { Choices } from "@/components/Choices"
import { PickSelect } from "@/components/PickSelect"
import { Field, FieldLegend, FieldLabel, FieldSet } from "@/components/ui/field"
import { LinkForm } from "@/features/linking/LinkForm"
import { AreaField, PickField, TextField } from "@/features/settings/inputs"
import { useChange } from "@/features/settings/queries"
import { SHORTCUT, slugify } from "@/features/settings/slugify"
import { api, unwrap, type Macro, type MacroActions, type MacroVisibility, type Priority } from "@/lib/api"
import { PRIORITIES, STATUSES, useEnumText } from "@/lib/enums"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { memberName, useLabels, useMembers } from "@/lib/workspace"

type Status = NonNullable<MacroActions["status"]>

const KEEP = "keep"
const NOBODY = "none"

export function MacroDialog({ macro, remove, onClose }: { macro?: Macro; remove?: Removal; onClose: () => void }) {
  const { t } = useLingui()
  const text = useEnumText()
  const { workspaceId: ws, canManage } = useSession()
  const labels = useLabels().data ?? []
  const members = useMembers().data ?? []
  const old = macro?.actions ?? {}
  const [visibility, setVisibility] = useState<MacroVisibility>(macro?.visibility ?? "personal")
  const [name, setName] = useState(macro?.name ?? "")
  const [typed, setTyped] = useState(macro?.shortcut)
  const [body, setBody] = useState(macro?.body ?? "")
  const [modes, setModes] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries((old.add_labels ?? []).map((id) => [id, "add"])),
    ...Object.fromEntries((old.remove_labels ?? []).map((id) => [id, "remove"])),
  }))
  const [assignee, setAssignee] = useState(old.assignee_id === undefined ? KEEP : (old.assignee_id ?? NOBODY))
  const [status, setStatus] = useState(old.snooze_minutes !== undefined ? "snoozed" : (old.status ?? KEEP))
  const [minutes, setMinutes] = useState(String(old.snooze_minutes ?? 60))
  const [priority, setPriority] = useState(old.priority ?? KEEP)
  const shortcut = typed ?? slugify(name)
  const valid = SHORTCUT.test(shortcut)
  const snooze = Number(minutes)
  const snoozeOk = status !== "snoozed" || (Number.isInteger(snooze) && snooze >= 1 && snooze <= 525600)
  const marked = (mode: string) => labels.filter((l) => modes[l.id] === mode).map((l) => l.id)
  const add = marked("add")
  const drop = marked("remove")
  const actions: MacroActions = {
    ...(add.length ? { add_labels: add } : {}),
    ...(drop.length ? { remove_labels: drop } : {}),
    ...(assignee === KEEP ? {} : { assignee_id: assignee === NOBODY ? null : assignee }),
    ...(status === KEEP ? {} : { status: status as Status }),
    ...(status === "snoozed" ? { snooze_minutes: snooze } : {}),
    ...(priority === KEEP ? {} : { priority: priority as Priority }),
  }
  const written = body.trim() ? body : null
  const save = useChange(
    (): Promise<unknown> =>
      macro
        ? unwrap(
            api.PATCH("/v1/macros/{macroId}", {
              params: { path: { macroId: macro.id } },
              body: { name, shortcut, body: written, actions },
            })
          )
        : unwrap(api.POST("/v1/macros", { body: { visibility, name, shortcut, body: written ?? undefined, actions } })),
    keys.macros(ws)
  )
  const keep = t`Leave as is`
  return (
    <LinkForm
      title={macro ? <Trans>Edit macro</Trans> : <Trans>New macro</Trans>}
      submit={<Trans>Save</Trans>}
      busy={save.isPending}
      ready={!!name.trim() && valid && snoozeOk && (!!written || Object.keys(actions).length > 0)}
      error={save.error}
      onSubmit={() => save.mutate(undefined, { onSuccess: onClose })}
      remove={remove && macro && { ...remove, id: macro.id }}
      onClose={onClose}
    >
      {!macro && canManage && (
        <Field>
          <FieldLabel>
            <Trans>Who can use it</Trans>
          </FieldLabel>
          <Choices
            label={t`Who can use it`}
            value={visibility}
            options={[
              ["personal", <Trans key="me">Only me</Trans>],
              ["shared", <Trans key="all">Everyone</Trans>],
            ]}
            onChange={setVisibility}
          />
        </Field>
      )}
      <TextField
        id="macro-name"
        label={<Trans>Name</Trans>}
        autoFocus
        maxLength={200}
        value={name}
        placeholder={t`Refund approved`}
        onChange={setName}
      />
      <TextField
        id="macro-shortcut"
        label={<Trans>Shortcut</Trans>}
        prefix="/"
        maxLength={64}
        value={shortcut}
        onChange={setTyped}
        hint={<Trans>Lowercase letters, digits and dashes.</Trans>}
        error={shortcut && !valid && <Trans>Use lowercase letters, digits and single dashes.</Trans>}
      />
      <AreaField id="macro-body" label={<Trans>Text</Trans>} rows={5} value={body} onChange={setBody} />
      {labels.length > 0 && (
        <FieldSet>
          <FieldLegend variant="label">
            <Trans>Labels</Trans>
          </FieldLegend>
          <ul className="flex max-h-48 flex-col gap-2 overflow-y-auto p-1">
            {labels.map((l) => (
              <li key={l.id} className="grid grid-cols-[1fr_9rem] items-center gap-3 text-sm">
                <span className="truncate">{l.name}</span>
                <PickSelect
                  label={l.name}
                  value={modes[l.id] ?? KEEP}
                  options={[
                    [KEEP, keep],
                    ["add", t`Add`],
                    ["remove", t`Remove`],
                  ]}
                  onChange={(mode) => setModes((all) => ({ ...all, [l.id]: mode }))}
                />
              </li>
            ))}
          </ul>
        </FieldSet>
      )}
      <PickField
        id="macro-assignee"
        label={<Trans>Assignee</Trans>}
        value={assignee}
        options={[[KEEP, keep], [NOBODY, t`Unassigned`], ...members.map((m) => [m.id, memberName(m)] as const)]}
        onChange={setAssignee}
      />
      <PickField
        id="macro-status"
        label={<Trans>Status</Trans>}
        value={status}
        options={[[KEEP, keep], ...STATUSES.map((s) => [s, text.status[s]] as const)]}
        onChange={setStatus}
      />
      {status === "snoozed" && (
        <TextField
          id="macro-minutes"
          label={<Trans>Snooze for (minutes)</Trans>}
          type="number"
          min={1}
          max={525600}
          value={minutes}
          onChange={setMinutes}
        />
      )}
      <PickField
        id="macro-priority"
        label={<Trans>Priority</Trans>}
        value={priority}
        options={[[KEEP, keep], ...PRIORITIES.map((p) => [p, text.priority[p]] as const)]}
        onChange={setPriority}
      />
    </LinkForm>
  )
}
