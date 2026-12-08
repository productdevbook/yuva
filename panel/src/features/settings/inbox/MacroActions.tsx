import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon, XIcon } from "lucide-react"
import { useState } from "react"

import { IconButton } from "@/components/IconButton"
import { MenuButton } from "@/components/MenuButton"
import { PickSelect } from "@/components/PickSelect"
import { CardRow, SaveCard } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { ManyField } from "@/features/settings/inputs"
import { api, unwrap, type Macro, type MacroActions as Actions, type Priority } from "@/lib/api"
import { PRIORITIES, useEnumText } from "@/lib/enums"
import { formatSpan } from "@/lib/format"
import { memberName, useLabels, useMembers } from "@/lib/workspace"
import { useChange } from "@/features/settings/queries"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

const KINDS = ["add_labels", "remove_labels", "status", "priority", "assignee"] as const
type Kind = (typeof KINDS)[number]
type Status = "open" | "pending" | "snoozed" | "closed"
const NOBODY = "none"

type Draft = {
  on: Kind[]
  add: string[]
  drop: string[]
  status: Status
  minutes: string
  priority: Priority
  assignee: string
}

function draftOf(a: Actions): Draft {
  const on = KINDS.filter((k) =>
    k === "add_labels"
      ? !!a.add_labels?.length
      : k === "remove_labels"
        ? !!a.remove_labels?.length
        : k === "status"
          ? !!a.status || a.snooze_minutes !== undefined
          : k === "priority"
            ? !!a.priority
            : a.assignee_id !== undefined
  )
  return {
    on,
    add: a.add_labels ?? [],
    drop: a.remove_labels ?? [],
    status: a.snooze_minutes !== undefined ? "snoozed" : (a.status ?? "closed"),
    minutes: String(a.snooze_minutes ?? 1440),
    priority: a.priority ?? "normal",
    assignee: a.assignee_id === undefined ? "" : (a.assignee_id ?? NOBODY),
  }
}

function actionsOf(d: Draft): Actions {
  const has = (k: Kind) => d.on.includes(k)
  return {
    ...(has("add_labels") && d.add.length ? { add_labels: d.add } : {}),
    ...(has("remove_labels") && d.drop.length ? { remove_labels: d.drop } : {}),
    ...(has("status") ? (d.status === "snoozed" ? { snooze_minutes: Number(d.minutes) } : { status: d.status }) : {}),
    ...(has("priority") ? { priority: d.priority } : {}),
    ...(has("assignee") && d.assignee ? { assignee_id: d.assignee === NOBODY ? null : d.assignee } : {}),
  }
}

export function MacroActionsCard({ macro }: { macro: Macro }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const { workspaceId: ws } = useSession()
  const labels = useLabels().data ?? []
  const members = useMembers().data ?? []
  const [d, setD] = useState(() => draftOf(macro.actions))
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }))
  const actions = actionsOf(d)
  const changed = JSON.stringify(actions) !== JSON.stringify(actionsOf(draftOf(macro.actions)))
  const minutes = Number(d.minutes)
  const snoozeOk =
    !d.on.includes("status") ||
    d.status !== "snoozed" ||
    (Number.isInteger(minutes) && minutes >= 1 && minutes <= 525600)
  const save = useChange(
    () => unwrap(api.PATCH("/v1/macros/{macroId}", { params: { path: { macroId: macro.id } }, body: { actions } })),
    keys.macros(ws)
  )
  const name: Record<Kind, string> = {
    add_labels: t`Add labels`,
    remove_labels: t`Remove labels`,
    status: t`Status`,
    priority: t`Priority`,
    assignee: t`Assignee`,
  }
  const labelOptions = labels.map((l) => [l.id, l.name] as const)
  const control = (k: Kind) => {
    switch (k) {
      case "add_labels":
      case "remove_labels":
        return (
          <ManyField
            id={`macro-${k}`}
            label={<span className="sr-only">{name[k]}</span>}
            hint={labels.length === 0 && t`Nothing to pick from yet.`}
            value={k === "add_labels" ? d.add : d.drop}
            options={labelOptions}
            onChange={(v) => set(k === "add_labels" ? { add: v } : { drop: v })}
          />
        )
      case "status":
        return (
          <div className="flex flex-wrap items-center gap-2">
            <PickSelect
              label={name.status}
              value={d.status}
              options={(["open", "pending", "snoozed", "closed"] as const).map((s): [string, string] => [
                s,
                text.status[s],
              ])}
              onChange={(status) => set({ status: status as Status })}
            />
            {d.status === "snoozed" && (
              <>
                <Input
                  type="number"
                  min={1}
                  max={525600}
                  aria-label={t`Snooze for (minutes)`}
                  className="w-28"
                  value={d.minutes}
                  aria-invalid={!snoozeOk || undefined}
                  onChange={(e) => set({ minutes: e.target.value })}
                />
                <span className="text-[13px] text-muted-foreground">
                  <Trans>minutes</Trans>
                  {snoozeOk && ` · ${formatSpan(minutes * 60, i18n.locale)}`}
                </span>
              </>
            )}
          </div>
        )
      case "priority":
        return (
          <PickSelect
            label={name.priority}
            value={d.priority}
            options={PRIORITIES.map((p): [string, string] => [p, text.priority[p]])}
            onChange={(priority) => set({ priority: priority as Priority })}
          />
        )
      case "assignee":
        return (
          <PickSelect
            label={name.assignee}
            placeholder={t`Pick a member`}
            value={d.assignee}
            options={[[NOBODY, t`Unassigned`], ...members.map((m) => [m.id, memberName(m)] as [string, string])]}
            onChange={(assignee) => set({ assignee })}
          />
        )
    }
  }
  const free = KINDS.filter((k) => !d.on.includes(k))
  return (
    <SaveCard
      id="actions"
      title={<Trans>Actions</Trans>}
      text={
        <Trans>
          Applied to the conversation when a message is sent with the macro; the agent can take any out first.
        </Trans>
      }
      note={<Trans>A macro needs a reply text, at least one action, or both. Snooze from 1 to 525,600 minutes.</Trans>}
      changed={changed}
      ready={snoozeOk && (!!macro.body || Object.keys(actions).length > 0)}
      saving={save.isPending}
      error={save.error}
      onCancel={() => setD(draftOf(macro.actions))}
      onSave={() => save.mutate(undefined)}
      after={
        <>
          {d.on.map((k) => (
            <CardRow key={k} className="items-start py-2.5 max-sm:flex-wrap">
              <span className="w-28 shrink-0 pt-1.5 text-[13px] font-medium">{name[k]}</span>
              <div className="min-w-0 flex-1">{control(k)}</div>
              <IconButton label={t`Take out ${name[k]}`} onClick={() => set({ on: d.on.filter((x) => x !== k) })}>
                <XIcon />
              </IconButton>
            </CardRow>
          ))}
          {free.length > 0 && (
            <CardRow>
              <MenuButton
                button={
                  <Button type="button" variant="ghost" size="sm" className="max-sm:h-10">
                    <PlusIcon data-icon="inline-start" />
                    <Trans>Add action</Trans>
                  </Button>
                }
              >
                {free.map((k) => (
                  <DropdownMenuItem key={k} onClick={() => set({ on: [...d.on, k] })}>
                    {name[k]}
                  </DropdownMenuItem>
                ))}
              </MenuButton>
            </CardRow>
          )}
        </>
      }
    />
  )
}
