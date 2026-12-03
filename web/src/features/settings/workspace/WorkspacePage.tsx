import { Trans } from "@lingui/react/macro"

import { useSettingsAbout } from "@/features/settings/SettingsFrame"
import { Page } from "@/components/common/FormParts"
import { SaveBarProvider } from "@/components/common/SaveBar"
import { SettingsHeader } from "@/components/common/SettingsShell"
import { BroadcastsSettings } from "@/features/settings/workspace/BroadcastsSettings"
import { DeleteWorkspace } from "@/features/settings/workspace/DeleteWorkspace"
import { FocusForm } from "@/features/settings/workspace/FocusForm"
import { RetentionForm } from "@/features/settings/workspace/RetentionForm"
import { useSession } from "@/lib/session"

export function WorkspacePage() {
  const { membership } = useSession()
  const about = useSettingsAbout()
  return (
    <Page testId="settings" width="form" className="@container gap-7">
      <SettingsHeader title={<Trans>General</Trans>} description={about.workspace} />
      <SaveBarProvider what={membership.workspace.name}>
        <div className="flex flex-col gap-7">
          <RetentionForm key={`r${membership.workspace.retention_days ?? 0}`} />
          <FocusForm key={`f${membership.workspace.focus ?? ""}`} />
        </div>
      </SaveBarProvider>
      <div data-flat="" className="flex flex-col gap-7">
        <BroadcastsSettings />
        <DeleteWorkspace />
      </div>
    </Page>
  )
}
