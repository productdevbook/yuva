import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import type { Removal } from "@/components/RemoveButton"
import { SelectList } from "@/components/SelectList"
import { Button } from "@/components/ui/button"
import { MacroDialog } from "@/features/settings/inbox/MacroDialog"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap, type Macro } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useMacros } from "@/lib/workspace"

export function MacrosPage() {
  const { t } = useLingui()
  const { workspaceId: ws, canManage } = useSession()
  const macros = useMacros()
  const [editing, setEditing] = useState<Macro | "new" | null>(null)
  const remove = useChange(
    (macroId: string) => unwrap(api.DELETE("/v1/macros/{macroId}", { params: { path: { macroId } } })),
    keys.macros(ws)
  )
  const removal: Removal = { description: <Trans>Shared macros are gone for everyone.</Trans>, run: remove.mutateAsync }
  const editable = (m: Macro) => m.visibility === "personal" || canManage
  const add = (
    <Button onClick={() => setEditing("new")}>
      <Trans>New macro</Trans>
    </Button>
  )
  return (
    <SettingsPage part="macros" list actions={!!macros.data?.length && add}>
      <Loaded
        query={macros}
        empty={<Trans>Save a reply together with what should happen to the conversation when you send it.</Trans>}
        action={add}
      >
        {(rows) => (
          <SelectList
            label={t`Macros`}
            onOpen={(id) => {
              const macro = rows.find((m) => m.id === id)
              if (macro && editable(macro)) setEditing(macro)
            }}
            rows={rows.map((m) => ({
              id: m.id,
              name: m.name,
              fixed: !editable(m),
              text: m.body ?? <Trans>Actions only</Trans>,
              end: (
                <span className="flex shrink-0 gap-3 text-muted-foreground">
                  {m.visibility === "shared" ? <Trans>Shared</Trans> : <Trans>Personal</Trans>}
                  <code>/{m.shortcut}</code>
                </span>
              ),
            }))}
            remove={removal}
          />
        )}
      </Loaded>
      {editing && (
        <MacroDialog
          macro={editing === "new" ? undefined : editing}
          remove={removal}
          onClose={() => setEditing(null)}
        />
      )}
    </SettingsPage>
  )
}
