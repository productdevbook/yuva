import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import type { Removal } from "@/components/RemoveButton"
import { SelectList } from "@/components/SelectList"
import { Button } from "@/components/ui/button"
import { useCounts } from "@/features/inbox/queries"
import { LinkForm } from "@/features/linking/LinkForm"
import { COLORS, ColorField } from "@/features/settings/ColorField"
import { TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap, type Label } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useLabels } from "@/lib/workspace"

function LabelDialog({ label, remove, onClose }: { label?: Label; remove?: Removal; onClose: () => void }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const [name, setName] = useState(label?.name ?? "")
  const [color, setColor] = useState(label?.color ?? COLORS[6])
  const body = { name: name.trim(), color }
  const save = useChange(
    (): Promise<unknown> =>
      label
        ? unwrap(api.PATCH("/v1/labels/{labelId}", { params: { path: { labelId: label.id } }, body }))
        : unwrap(api.POST("/v1/labels", { body })),
    keys.labels(ws)
  )
  return (
    <LinkForm
      title={label ? <Trans>Edit label</Trans> : <Trans>New label</Trans>}
      description={<Trans>Labels sort conversations by topic, such as billing or bugs.</Trans>}
      submit={label ? <Trans>Save</Trans> : <Trans>Add label</Trans>}
      busy={save.isPending}
      ready={!!body.name}
      remove={remove && label && { ...remove, id: label.id }}
      error={save.error}
      onSubmit={() => save.mutate(undefined, { onSuccess: onClose })}
      onClose={onClose}
    >
      <TextField
        id="label-name"
        label={<Trans>Name</Trans>}
        autoFocus
        maxLength={64}
        value={name}
        placeholder={t`Billing`}
        onChange={setName}
      />
      <ColorField id="label-color" label={<Trans>Color</Trans>} value={color} onChange={setColor} />
    </LinkForm>
  )
}

export function LabelsPage() {
  const { t } = useLingui()
  const { workspaceId: ws, canManage } = useSession()
  const labels = useLabels()
  const counts = useCounts(["conversation"], null).data
  const [editing, setEditing] = useState<Label | "new" | null>(null)
  const remove = useChange(
    (labelId: string) => unwrap(api.DELETE("/v1/labels/{labelId}", { params: { path: { labelId } } })),
    keys.labels(ws)
  )
  const removal: Removal | undefined = canManage
    ? { description: <Trans>They are removed from every conversation.</Trans>, run: remove.mutateAsync }
    : undefined
  const add = canManage && (
    <Button onClick={() => setEditing("new")}>
      <Trans>New label</Trans>
    </Button>
  )
  return (
    <SettingsPage part="labels" list actions={!!labels.data?.length && add}>
      <Loaded
        query={labels}
        empty={<Trans>Labels sort conversations by topic, such as billing or bugs.</Trans>}
        action={add}
      >
        {(rows) => (
          <SelectList
            label={t`Labels`}
            onOpen={canManage ? (id) => setEditing(rows.find((l) => l.id === id) ?? null) : undefined}
            rows={rows.map((l) => {
              const open = counts?.labels.find((c) => c.id === l.id)?.count ?? 0
              return {
                id: l.id,
                name: l.name,
                icon: <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: l.color }} />,
                end: open > 0 && (
                  <span className="text-muted-foreground tabular-nums">
                    <Trans>{open} open</Trans>
                  </span>
                ),
              }
            })}
            remove={removal}
          />
        )}
      </Loaded>
      {editing && (
        <LabelDialog
          label={editing === "new" ? undefined : editing}
          remove={removal}
          onClose={() => setEditing(null)}
        />
      )}
    </SettingsPage>
  )
}
