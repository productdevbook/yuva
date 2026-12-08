import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { InboxIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"

import { LabelPill } from "@/components/LabelPill"
import { ConfirmButton, EditorRow, RowButton } from "@/components/SettingsBlocks"
import {
  CardFoot,
  CardPreview,
  CardRow,
  CardSearch,
  CardStack,
  SaveCard,
  SettingsCard,
} from "@/components/SettingsCard"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useCounts } from "@/features/inbox/queries"
import { COLORS, ColorField } from "@/features/settings/ColorField"
import { TextField } from "@/features/settings/inputs"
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
    (body: { name: string; color: string }): Promise<unknown> =>
      label
        ? unwrap(api.PATCH("/v1/labels/{labelId}", { params: { path: { labelId: label.id } }, body }))
        : unwrap(api.POST("/v1/labels", { body })),
    keys.labels(ws)
  )
}

function LabelFields({
  id,
  name,
  color,
  taken,
  onName,
  onColor,
}: {
  id: string
  name: string
  color: string
  taken: boolean
  onName: (v: string) => void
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
      <ColorField id={`${id}-color`} label={<Trans>Color</Trans>} value={color} onChange={onColor} />
    </>
  )
}

function Preview({ name, color }: { name: string; color: string }) {
  const { t } = useLingui()
  return (
    <CardPreview icon={<InboxIcon />} label={<Trans>How it looks in the inbox</Trans>}>
      <div className="flex flex-col gap-2 rounded-lg border bg-card p-3">
        <div aria-hidden className="h-2 w-40 rounded-full bg-muted" />
        <div className="flex flex-wrap items-center gap-2">
          <div aria-hidden className="h-2 w-32 rounded-full bg-muted" />
          <LabelPill name={name.trim() || t`Label`} color={color} />
        </div>
      </div>
    </CardPreview>
  )
}

function NewLabel({ labels, onClose }: { labels: Label[]; onClose: () => void }) {
  const [name, setName] = useState("")
  const [color, setColor] = useState(COLORS[6])
  const save = useSaveLabel()
  const taken = labels.some((l) => l.name.toLowerCase() === name.trim().toLowerCase())
  return (
    <SaveCard
      title={<Trans>New label</Trans>}
      changed
      ready={!!name.trim() && !taken}
      saving={save.isPending}
      error={save.error}
      submit={<Trans>Add label</Trans>}
      note={<Trans>Names up to 64 characters; two labels cannot share a name.</Trans>}
      onCancel={onClose}
      onSave={() => save.mutate({ name: name.trim(), color }, { onSuccess: onClose })}
      preview={<Preview name={name} color={color} />}
    >
      <LabelFields id="new-label" name={name} color={color} taken={taken} onName={setName} onColor={setColor} />
    </SaveCard>
  )
}

function EditLabel({ label, labels, onClose }: { label: Label; labels: Label[]; onClose: () => void }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const [name, setName] = useState(label.name)
  const [color, setColor] = useState(label.color)
  const save = useSaveLabel(label)
  const remove = useChange(
    () => unwrap(api.DELETE("/v1/labels/{labelId}", { params: { path: { labelId: label.id } } })),
    keys.labels(ws)
  )
  const taken = labels.some((l) => l.id !== label.id && l.name.toLowerCase() === name.trim().toLowerCase())
  const changed = name.trim() !== label.name || color !== label.color
  return (
    <EditorRow
      label={
        <>
          <LabelPill name={label.name} color={label.color} />
          {name.trim() !== label.name && (
            <span className="text-xs text-muted-foreground">
              <Trans>was: {label.name}</Trans>
            </span>
          )}
        </>
      }
      note={<Trans>The new name shows at once on every conversation and rule that uses the label.</Trans>}
      changed={changed}
      ready={changed && !!name.trim() && !taken}
      saving={save.isPending}
      error={save.error}
      onCancel={onClose}
      onSave={() => save.mutate({ name: name.trim(), color }, { onSuccess: onClose })}
      remove={
        <ConfirmButton
          variant="ghost"
          title={t`Delete the label ${label.name}?`}
          description={<Trans>It is removed from every conversation.</Trans>}
          confirm={<Trans>Delete</Trans>}
          run={() => remove.mutateAsync()}
        >
          <Trans>Delete…</Trans>
        </ConfirmButton>
      }
    >
      <LabelFields id={label.id} name={name} color={color} taken={taken} onName={setName} onColor={setColor} />
    </EditorRow>
  )
}

function OpenCount({ label, open }: { label: Label; open: number }) {
  if (open === 0)
    return (
      <span className="shrink-0 text-[13px] text-muted-foreground">
        <Trans>No open conversations</Trans>
      </span>
    )
  return (
    <Link
      to={`/inbox?label_id=${label.id}`}
      className="shrink-0 text-[13px] text-muted-foreground tabular-nums hover:text-foreground hover:underline"
    >
      <Plural value={open} one="# open conversation" other="# open conversations" />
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
      <Trans>New label</Trans>
    </Button>
  )
  const total = labels.data?.length
  return (
    <SettingsPage
      part="labels"
      badges={
        total !== undefined && <Badge variant="secondary">{new Intl.NumberFormat(i18n.locale).format(total)}</Badge>
      }
      meta={<Trans>Labels sort conversations by topic; rules, reply times and reports filter by them.</Trans>}
      actions={add}
    >
      <Loaded query={labels}>
        {(rows) => {
          const q = query.trim().toLowerCase()
          const shown = rows.filter((l) => !q || l.name.toLowerCase().includes(q))
          return (
            <CardStack>
              {open === "new" && <NewLabel labels={rows} onClose={() => setOpen(null)} />}
              <SettingsCard>
                {rows.length > 0 && (
                  <CardSearch
                    label={t`Search labels`}
                    value={query}
                    onChange={setQuery}
                    count={<Plural value={rows.length} one="# label" other="# labels" />}
                  />
                )}
                {rows.length === 0 && (
                  <div className="flex flex-col items-center gap-2 px-4 py-6 text-center text-[13px] text-muted-foreground">
                    <Trans>Labels sort conversations by topic, such as billing or bugs.</Trans>
                  </div>
                )}
                {shown.map((l) =>
                  open === l.id ? (
                    <EditLabel key={l.id} label={l} labels={rows} onClose={() => setOpen(null)} />
                  ) : (
                    <CardRow key={l.id}>
                      <div className="min-w-0 flex-1">
                        <LabelPill name={l.name} color={l.color} />
                      </div>
                      <OpenCount label={l} open={counts?.labels.find((c) => c.id === l.id)?.count ?? 0} />
                      {canManage && (
                        <RowButton aria-label={t`Edit ${l.name}`} onClick={() => setOpen(l.id)}>
                          <Trans>Edit</Trans>
                        </RowButton>
                      )}
                    </CardRow>
                  )
                )}
                {rows.length > 0 && shown.length === 0 && (
                  <CardRow className="justify-center text-muted-foreground">
                    <Trans>No label matches this search.</Trans>
                  </CardRow>
                )}
                <CardFoot
                  note={
                    <Trans>
                      Select a count to open the conversations with that label. A deleted label leaves every
                      conversation.
                    </Trans>
                  }
                />
              </SettingsCard>
            </CardStack>
          )
        }}
      </Loaded>
    </SettingsPage>
  )
}
