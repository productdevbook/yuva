import { Trans } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorLine } from "@/components/common"
import { FocusChoice } from "@/components/common/FocusChoice"
import { useSaveBarEntry } from "@/components/common/SaveBar"
import { SettingsGroup } from "@/components/common/SettingsGroup"
import { useSaveFocus } from "@/features/settings/workspace/focus"
import type { WorkspaceFocus } from "@/lib/api"
import { useSession } from "@/lib/session"

export function FocusForm() {
  const { membership, canManage } = useSession()
  const current = membership.workspace.focus
  const [picked, setPicked] = useState<WorkspaceFocus | undefined>(current)
  const save = useSaveFocus()
  const submit = useSaveBarEntry({ enabled: !!picked && picked !== current, pending: save.isPending })
  return (
    <SettingsGroup
      id="w-focus"
      flush
      title={<Trans>What Yuva is for</Trans>}
      description={<Trans>Sets what you see first: the Setup cards, the sidebar and the page Yuva opens on.</Trans>}
      onSubmit={() => picked && save.mutate(picked)}
      className="scroll-mt-4"
      testId="workspace-focus"
    >
      <FocusChoice value={picked} onChange={setPicked} disabled={!canManage} ruled />
      {!canManage && (
        <p className="m-0 py-3 text-caption text-muted-foreground">
          <Trans>Only owners and admins can change this.</Trans>
        </p>
      )}
      {save.error ? <ErrorLine error={save.error} className="py-3" /> : null}
      <button type="submit" hidden ref={submit} tabIndex={-1} aria-hidden />
    </SettingsGroup>
  )
}
