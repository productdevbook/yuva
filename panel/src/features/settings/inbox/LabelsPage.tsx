import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { LabelPill } from "@/components/LabelPill"
import { ListEmpty } from "@/components/List"
import { SettingCard, SettingLine, OpenCount as Open } from "@/components/SettingRow"
import { CardSearch } from "@/components/SettingsCard"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useCounts } from "@/features/inbox/queries"
import { LinkForm } from "@/features/linking/LinkForm"
import { COLORS, ColorField } from "@/features/settings/ColorField"
import { AreaField, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap, type Label } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useLabels } from "@/lib/workspace"

function useSaveLabel(label?: Label) {
  const { workspaceId: ws } = useSession()
  return useChange(
    (body: { name: string; color: string; description: string }): Promise<unknown> =>
      label
        ? unwrap(api.PATCH("/v1/labels/{labelId}", { params: { path: { labelId: label.id } }, body }))
        : unwrap(api.POST("/v1/labels", { body })),
    keys.labels(ws)
  )
}

function LabelFields({
  id,
  name,
  description,
  color,
  taken,
  onName,
  onDescription,
  onColor,
}: {
  id: string
  name: string
  description: string
  color: string
  taken: boolean
  onName: (v: string) => void
  onDescription: (v: string) => void
  onColor: (v: string) => void
}) {
  const { t } = useLingui()
  return (
    <>
      <TextField
        id={`${id}-name`}
        label={<Trans>Name</Trans>}
        autoFocus
        maxLength={64}
        className="max-w-sm"
        value={name}
        placeholder={t`Billing`}
        error={taken && <Trans>Another label already has this name.</Trans>}
        onChange={onName}
      />
      <AreaField
        id={`${id}-description`}
        label={
          <>
            <Trans>Description</Trans>
            <span className="font-normal text-muted-foreground">
              <Trans>Optional</Trans>
            </span>
          </>
        }
        rows={2}
        maxLength={200}
        value={description}
        placeholder={t`When a ticket e-mail never reaches the customer.`}
        hint={
          <Trans>Shown when picking a label and under its name in the list, so teammates pick the right one.</Trans>
        }
        onChange={onDescription}
      />
      <ColorField id={`${id}-color`} label={<Trans>Color</Trans>} value={color} onChange={onColor} />
    </>
  )
}

function LabelDialog({ label, labels, onClose }: { label?: Label; labels: Label[]; onClose: () => void }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const [name, setName] = useState(label?.name ?? "")
  const [description, setDescription] = useState(label?.description ?? "")
  const [color, setColor] = useState(label?.color ?? COLORS[6])
  const save = useSaveLabel(label)
  const remove = useChange(
    (id: string) => unwrap(api.DELETE("/v1/labels/{labelId}", { params: { path: { labelId: id } } })),
    keys.labels(ws)
  )
  const taken = labels.some((l) => l.id !== label?.id && l.name.toLowerCase() === name.trim().toLowerCase())
  const changed =
    !label || name.trim() !== label.name || color !== label.color || description.trim() !== label.description
  return (
    <LinkForm
      title={label ? t`Edit ${label.name}` : t`New label`}
      description={
        label ? (
          <Trans>The new name shows at once on every conversation and rule that uses the label.</Trans>
        ) : undefined
      }
      submit={label ? <Trans>Save</Trans> : <Trans>Add label</Trans>}
      busy={save.isPending}
      ready={!!name.trim() && !taken}
      error={save.error}
      remove={
        label && {
          id: label.id,
          label: t`Delete the label`,
          description: <Trans>It is removed from every conversation.</Trans>,
          run: (id) => remove.mutateAsync(id),
        }
      }
      onSubmit={() =>
        changed
          ? save.mutate({ name: name.trim(), color, description: description.trim() }, { onSuccess: onClose })
          : onClose()
      }
      onClose={onClose}
    >
      <LabelFields
        id={label?.id ?? "new-label"}
        name={name}
        description={description}
        color={color}
        taken={taken}
        onName={setName}
        onDescription={setDescription}
        onColor={setColor}
      />
      <div className="flex items-center gap-2 text-[13px] text-ink-quiet">
        <Trans>In the inbox:</Trans>
        <LabelPill name={name.trim() || t`Label`} color={color} />
      </div>
    </LinkForm>
  )
}

function OpenCount({ label, open }: { label: Label; open: number }) {
  if (open === 0) return <Trans>No open conversations</Trans>
  return (
    <Link to={`/inbox?label_id=${label.id}`} className="tabular-nums hover:text-ink hover:underline">
      <Open n={open} />
    </Link>
  )
}

export function LabelsPage() {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const labels = useLabels()
  const counts = useCounts(["conversation"], null).data
  const [open, setOpen] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const add = canManage && (
    <Button onClick={() => setOpen("new")}>
      <PlusIcon data-icon="inline-start" />
      <Trans>Add label</Trans>
    </Button>
  )
  const total = labels.data?.length
  return (
    <SettingsPage
      part="labels"
      wide
      meta={
        total !== undefined && <Badge variant="secondary">{new Intl.NumberFormat(i18n.locale).format(total)}</Badge>
      }
      intro={
        <Trans>Labels sort conversations by topic, such as billing or bugs; rules and reports filter by them.</Trans>
      }
      actions={add}
    >
      <Loaded query={labels}>
        {(rows) => {
          const q = query.trim().toLowerCase()
          const shown = rows.filter(
            (l) => !q || l.name.toLowerCase().includes(q) || l.description.toLowerCase().includes(q)
          )
          const editing = rows.find((l) => l.id === open)
          return (
            <>
              <SettingCard label={t`Labels`}>
                {rows.length > 8 && (
                  <CardSearch
                    label={t`Search labels`}
                    value={query}
                    onChange={setQuery}
                    count={<Plural value={rows.length} one="# label" other="# labels" />}
                  />
                )}
                {rows.length === 0 && (
                  <ListEmpty
                    title={<Trans>No labels yet</Trans>}
                    text={<Trans>Labels sort conversations by topic, such as billing or bugs.</Trans>}
                  />
                )}
                {shown.map((l) => (
                  <SettingLine
                    key={l.id}
                    lead={<span aria-hidden className="size-4 shrink-0 rounded-sm" style={{ background: l.color }} />}
                    title={l.name}
                    text={
                      <>
                        <OpenCount label={l} open={counts?.labels.find((c) => c.id === l.id)?.count ?? 0} />
                        {l.description && <> · {l.description}</>}
                      </>
                    }
                    end={
                      canManage && (
                        <Button variant="ghost" size="sm" aria-label={t`Edit ${l.name}`} onClick={() => setOpen(l.id)}>
                          <Trans>Edit</Trans>
                        </Button>
                      )
                    }
                  />
                ))}
                {rows.length > 0 && shown.length === 0 && (
                  <p className="px-4 py-3 text-center text-ink-quiet">
                    <Trans>No label matches this search.</Trans>
                  </p>
                )}
              </SettingCard>
              {open === "new" && <LabelDialog labels={rows} onClose={() => setOpen(null)} />}
              {editing && <LabelDialog key={editing.id} label={editing} labels={rows} onClose={() => setOpen(null)} />}
            </>
          )
        }}
      </Loaded>
    </SettingsPage>
  )
}
