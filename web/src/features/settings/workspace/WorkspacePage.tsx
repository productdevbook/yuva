import { SaveBarProvider } from "@/components/common/SaveBar"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { BroadcastsSettings } from "@/features/settings/workspace/BroadcastsSettings"
import { DeleteWorkspace } from "@/features/settings/workspace/DeleteWorkspace"
import { FocusForm } from "@/features/settings/workspace/FocusForm"
import { RetentionForm } from "@/features/settings/workspace/RetentionForm"
import { useSession } from "@/lib/session"

export function WorkspacePage() {
  const { membership } = useSession()
  return (
    <SettingsPage part="workspace">
      <SaveBarProvider what={membership.workspace.name}>
        <div className="flex flex-col gap-7">
          <RetentionForm key={`r${membership.workspace.retention_days ?? 0}`} />
          <FocusForm key={`f${membership.workspace.focus ?? ""}`} />
        </div>
      </SaveBarProvider>
      <div className="flex flex-col gap-7">
        <BroadcastsSettings />
        <DeleteWorkspace />
      </div>
    </SettingsPage>
  )
}
