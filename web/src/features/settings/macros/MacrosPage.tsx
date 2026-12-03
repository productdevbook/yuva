import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { PencilIcon, PlusIcon, Trash2Icon, ZapIcon } from "lucide-react"
import { useState } from "react"

import { ErrorLine, useConfirm } from "@/components/common"
import { EachBulkBar } from "@/components/common/EachBulk"
import { EmptyView } from "@/components/common/EmptyView"
import { ListRow, type RowCheck } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { Button } from "@/components/ui/button"
import { GeneralHeader, Intro } from "@/features/settings/GeneralTabs"
import { MacroForm } from "@/features/settings/macros/MacroForm"
import { SettingsList } from "@/components/common/SettingsGroup"
import { ToneChip } from "@/components/common/ToneChip"
import { api, unwrap, type Macro } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSelection } from "@/hooks/use-selection"
import { useSession } from "@/lib/session"
import { useMacros } from "@/lib/workspace"

export function MacrosPage() {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { workspaceId: ws, canManage } = useSession()
  const macros = useMacros()
  const [editing, setEditing] = useState<Macro | "new" | null>(null)
  const [confirm, confirmDialog] = useConfirm()
  const remove = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/v1/macros/{macroId}", { params: { path: { macroId: id } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.macros(ws) }),
  })
  const rows = macros.data ?? []
  const selectable = rows.filter((m) => m.visibility === "personal" || canManage)
  const selection = useSelection(selectable.map((m) => m.id))
  const check = (m: Macro): RowCheck => ({
    checked: selection.has(m.id),
    selecting: selection.selecting,
    name: m.name,
    onToggle: (range) => selection.toggle(m.id, range),
  })
  const add = (
    <Button size="bar" variant="ink" onClick={() => setEditing("new")} disabled={!!editing} data-testid="macro-new">
      <PlusIcon />
      <Trans>New macro</Trans>
    </Button>
  )
  return (
    <>
      <GeneralHeader current="macros" plain />
      <Intro action={add}>
        <Trans>
          A macro is a reply plus actions: labels, assignee, status, priority or snooze. Type / and its shortcut in the
          composer; the actions apply when the reply is sent.
        </Trans>
      </Intro>
      {editing && (
        <MacroForm
          key={editing === "new" ? "new" : editing.id}
          macro={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {macros.isPending ? (
        <SettingsList>
          <ListSkeleton rows={3} />
        </SettingsList>
      ) : rows.length === 0 ? (
        <EmptyView
          icon={<ZapIcon aria-hidden className="size-6 text-faint" />}
          title={<Trans>No macros yet</Trans>}
          text={<Trans>Save a reply together with what should happen to the conversation when you send it.</Trans>}
          testId="macros-empty"
        />
      ) : (
        <>
          {selectable.length > 0 && <SelectAllRow selection={selection} total={selectable.length} />}
          <SettingsList label={t`Macros`} testId="macros-list">
            {rows.map((m) => {
              const editable = m.visibility === "personal" || canManage
              return (
                <ListRow
                  key={m.id}
                  rowId={m.id}
                  testId="macro-row"
                  variant="two-line"
                  check={editable ? check(m) : undefined}
                  sender={m.name}
                  title={m.body ?? <Trans>Actions only</Trans>}
                  labels={
                    <ToneChip>{m.visibility === "shared" ? <Trans>Shared</Trans> : <Trans>Personal</Trans>}</ToneChip>
                  }
                  meta={<span className="font-mono">/{m.shortcut}</span>}
                  action={
                    editable && (
                      <>
                        <Button variant="plain" size="icon-bar" aria-label={t`Edit`} onClick={() => setEditing(m)}>
                          <PencilIcon />
                        </Button>
                        <Button
                          variant="plain"
                          size="icon-bar"
                          aria-label={t`Delete`}
                          onClick={() =>
                            confirm({
                              title: <Trans>Delete this macro?</Trans>,
                              confirm: <Trans>Delete</Trans>,
                              run: () => remove.mutate(m.id),
                            })
                          }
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
      <ErrorLine error={macros.error ?? remove.error} />
      <EachBulkBar
        selection={selection}
        name={(id) => rows.find((m) => m.id === id)?.name ?? id}
        placement="sticky"
        actions={[
          {
            key: "delete",
            label: <Trans>Delete</Trans>,
            title: t`Delete the selected macros`,
            icon: <Trash2Icon aria-hidden />,
            bad: true,
            deletes: true,
            confirm: { title: <Trans>Delete the selected macros?</Trans>, confirm: <Trans>Delete</Trans> },
            run: (id) => unwrap(api.DELETE("/v1/macros/{macroId}", { params: { path: { macroId: id } } })),
            after: () => void qc.invalidateQueries({ queryKey: keys.macros(ws) }),
          },
        ]}
      />
      {confirmDialog}
    </>
  )
}
