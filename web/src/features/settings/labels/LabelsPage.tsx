import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { PencilIcon, PlusIcon, TagIcon, Trash2Icon } from "lucide-react"
import { useState } from "react"

import { ErrorLine, useConfirm } from "@/components/common"
import { EachBulkBar } from "@/components/common/EachBulk"
import { EmptyView } from "@/components/common/EmptyView"
import { ListRow, type RowCheck } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { Button } from "@/components/ui/button"
import { useCounts } from "@/features/inbox/queries"
import { GeneralHeader, Intro } from "@/features/settings/GeneralTabs"
import { LabelForm } from "@/features/settings/labels/LabelForm"
import { SettingsList } from "@/components/common/SettingsGroup"
import { mix } from "@/components/common/FormParts"
import { api, unwrap, type Label } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSelection } from "@/hooks/use-selection"
import { useSession } from "@/lib/session"
import { useLabels } from "@/lib/workspace"

export function LabelsPage() {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { workspaceId: ws, canManage } = useSession()
  const labels = useLabels()
  const counts = useCounts(["conversation"], null)
  const open = new Map((counts.data?.labels ?? []).map((c) => [c.id, c.count]))
  const [editing, setEditing] = useState<Label | "new" | null>(null)
  const [confirm, confirmDialog] = useConfirm()
  const remove = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/v1/labels/{labelId}", { params: { path: { labelId: id } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.labels(ws) }),
  })
  const rows = labels.data ?? []
  const selection = useSelection(canManage ? rows.map((l) => l.id) : [])
  const check = (l: Label): RowCheck => ({
    checked: selection.has(l.id),
    selecting: selection.selecting,
    name: l.name,
    onToggle: (range) => selection.toggle(l.id, range),
  })
  const add = canManage && (
    <Button size="bar" variant="ink" onClick={() => setEditing("new")} disabled={!!editing} data-testid="label-new">
      <PlusIcon />
      <Trans>New label</Trans>
    </Button>
  )
  return (
    <>
      <GeneralHeader current="labels" plain />
      <Intro action={add}>
        <Trans>Sort conversations by topic. Each label also gets its own view in the sidebar.</Trans>
      </Intro>
      {editing && (
        <LabelForm
          key={editing === "new" ? "new" : editing.id}
          label={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {labels.isPending ? (
        <SettingsList>
          <ListSkeleton rows={3} />
        </SettingsList>
      ) : rows.length === 0 ? (
        <EmptyView
          icon={<TagIcon aria-hidden className="size-6 text-faint" />}
          title={<Trans>No labels yet</Trans>}
          text={<Trans>Labels sort conversations by topic, such as billing or bugs.</Trans>}
          testId="labels-empty"
        />
      ) : (
        <>
          {canManage && <SelectAllRow selection={selection} total={rows.length} />}
          <SettingsList label={t`Labels`} testId="labels-list">
            {rows.map((l) => {
              const n = open.get(l.id) ?? 0
              return (
                <ListRow
                  key={l.id}
                  rowId={l.id}
                  testId="label-row"
                  check={canManage ? check(l) : undefined}
                  title={
                    <span
                      className="inline-flex max-w-48 min-w-0 items-center rounded-sm px-1.5 text-caption font-medium"
                      style={{ color: l.color, backgroundColor: mix(l.color, 12) }}
                    >
                      <span className="truncate">{l.name}</span>
                    </span>
                  }
                  secondary={
                    counts.data && (
                      <span data-testid="label-count">
                        <Plural value={n} one="# open conversation" other="# open conversations" />
                      </span>
                    )
                  }
                  meta={<span className="font-mono phone:hidden">{l.color}</span>}
                  action={
                    canManage && (
                      <>
                        <Button variant="plain" size="icon-bar" aria-label={t`Edit`} onClick={() => setEditing(l)}>
                          <PencilIcon />
                        </Button>
                        <Button
                          variant="plain"
                          size="icon-bar"
                          aria-label={t`Delete`}
                          onClick={() => {
                            const name = l.name
                            confirm({
                              title: <Trans>Delete the label {name}?</Trans>,
                              description: <Trans>It is removed from every conversation.</Trans>,
                              confirm: <Trans>Delete</Trans>,
                              run: () => remove.mutate(l.id),
                            })
                          }}
                        >
                          <Trash2Icon />
                        </Button>
                      </>
                    )
                  }
                />
              )
            })}
          </SettingsList>
        </>
      )}
      <ErrorLine error={labels.error ?? remove.error} />
      {canManage && (
        <EachBulkBar
          selection={selection}
          name={(id) => rows.find((l) => l.id === id)?.name ?? id}
          placement="sticky"
          actions={[
            {
              key: "delete",
              label: <Trans>Delete</Trans>,
              title: t`Delete the selected labels`,
              icon: <Trash2Icon aria-hidden />,
              bad: true,
              deletes: true,
              confirm: {
                title: <Trans>Delete the selected labels?</Trans>,
                description: <Trans>They are removed from every conversation.</Trans>,
                confirm: <Trans>Delete</Trans>,
              },
              run: (id) => unwrap(api.DELETE("/v1/labels/{labelId}", { params: { path: { labelId: id } } })),
              after: () => void qc.invalidateQueries({ queryKey: keys.labels(ws) }),
            },
          ]}
        />
      )}
      {confirmDialog}
    </>
  )
}
