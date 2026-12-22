import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { InboxIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { LabelPill } from "@/components/LabelPill"
import { Card, CardFoot, CardPreview, CardRow, CardSearch, CardStack, SaveCard } from "@/components/SettingsCard"
import { ConfirmButton, EditorRow, RowButton } from "@/components/SettingsBlocks"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useCounts } from "@/features/inbox/queries"
import { COLORS, ColorField } from "@/features/settings/ColorField"
import { AreaField, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useReturnFocus } from "@/hooks/use-return-focus"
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

function Preview({ name, color, description }: { name: string; color: string; description: string }) {
  const { t } = useLingui()
  return (
    <CardPreview icon={<InboxIcon />} label={<Trans>How it looks in the inbox</Trans>}>
      <div className="flex flex-col gap-2 rounded-lg border bg-card p-3">
        <div aria-hidden className="h-2 w-40 rounded-full bg-muted" />
        <div className="flex flex-wrap items-center gap-2">
          <div aria-hidden className="h-2 w-32 rounded-full bg-muted" />
          <LabelPill name={name.trim() || t`Label`} color={color} />
        </div>
        {description.trim() && (
          <p className="w-fit max-w-full rounded-md bg-foreground px-2 py-1 text-xs text-background">
            {description.trim()}
          </p>
        )}
      </div>
    </CardPreview>
  )
}

function NewLabel({ labels, onClose }: { labels: Label[]; onClose: () => void }) {
  useReturnFocus()
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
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
      note={<Trans>Names up to 64 characters, descriptions up to 200; two labels cannot share a name.</Trans>}
      onCancel={onClose}
      onSave={() => save.mutate({ name: name.trim(), color, description: description.trim() }, { onSuccess: onClose })}
      preview={<Preview name={name} color={color} description={description} />}
    >
      <LabelFields
        id="new-label"
        name={name}
        description={description}
        color={color}
        taken={taken}
        onName={setName}
        onDescription={setDescription}
        onColor={setColor}
      />
    </SaveCard>
  )
}

function EditLabel({ label, labels, onClose }: { label: Label; labels: Label[]; onClose: () => void }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const [name, setName] = useState(label.name)
  const [description, setDescription] = useState(label.description)
  const [color, setColor] = useState(label.color)
  const save = useSaveLabel(label)
  const remove = useChange(
    () => unwrap(api.DELETE("/v1/labels/{labelId}", { params: { path: { labelId: label.id } } })),
    keys.labels(ws)
  )
  const taken = labels.some((l) => l.id !== label.id && l.name.toLowerCase() === name.trim().toLowerCase())
  const changed = name.trim() !== label.name || color !== label.color || description.trim() !== label.description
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
      onSave={() => save.mutate({ name: name.trim(), color, description: description.trim() }, { onSuccess: onClose })}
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
      <LabelFields
        id={label.id}
        name={name}
        description={description}
        color={color}
        taken={taken}
        onName={setName}
        onDescription={setDescription}
        onColor={setColor}
      />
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
      meta={
        total !== undefined && <Badge variant="secondary">{new Intl.NumberFormat(i18n.locale).format(total)}</Badge>
      }
      intro={<Trans>Labels sort conversations by topic; rules, reply times and reports filter by them.</Trans>}
      actions={add}
    >
      <Loaded query={labels}>
        {(rows) => {
          const q = query.trim().toLowerCase()
          const shown = rows.filter(
            (l) => !q || l.name.toLowerCase().includes(q) || l.description.toLowerCase().includes(q)
          )
          return (
            <CardStack>
              {open === "new" && <NewLabel labels={rows} onClose={() => setOpen(null)} />}
              <Card bare>
                {rows.length > 8 && (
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
                      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                        <LabelPill name={l.name} color={l.color} />
                        {l.description && <p className="text-[13px] text-muted-foreground">{l.description}</p>}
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
              </Card>
            </CardStack>
          )
        }}
      </Loaded>
    </SettingsPage>
  )
}
