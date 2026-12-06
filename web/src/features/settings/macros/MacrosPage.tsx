import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { PencilIcon, Trash2Icon } from "lucide-react"
import { useState } from "react"

import { ErrorLine, useConfirm } from "@/components/common"
import { EachBulkBar } from "@/components/common/EachBulk"
import { ListRow, type RowCheck } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import type { PrimaryAction } from "@/components/shell/PageHeader"
import { Button } from "@/components/ui/button"
import { SettingsEmpty, SettingsPage } from "@/features/settings/SettingsPage"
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
  const add: PrimaryAction | undefined = editing
    ? undefined
    : { label: t`New macro`, onClick: () => setEditing("new"), testId: "macro-new" }
  return (
    <SettingsPage part="macros" width="list" primary={add}>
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
        <SettingsEmpty action={add} testId="macros-empty">
          <Trans>Save a reply together with what should happen to the conversation when you send it.</Trans>
        </SettingsEmpty>
      ) : (
        <>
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
    </SettingsPage>
  )
}
