import { Trans } from "@lingui/react/macro"
import { BanIcon, ClockIcon, ShieldAlertIcon } from "lucide-react"
import { Suspense, useState } from "react"

import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"

const ApprovalDialog = lazy(() =>
  import("@/features/broadcasts/ApprovalDialog").then((m) => ({ default: m.ApprovalDialog }))
)

export function StatusNotice() {
  const { membership } = useSession()
  const [asking, setAsking] = useState(false)
  const s = membership.workspace.broadcasts
  const owner = membership.role === "owner"
  if (s?.mode === "off")
    return (
      <Alert>
        <BanIcon />
        <AlertDescription>
          <Trans>
            Broadcasts are turned off on this server. Lists and their forms still work, so you can collect subscribers.
          </Trans>
        </AlertDescription>
      </Alert>
    )
  if (s?.status === "approval_required")
    return (
      <Alert id="broadcast-approval">
        <ShieldAlertIcon />
        <AlertDescription>
          {owner ? (
            <Trans>
              This server sends broadcasts for a workspace once its operator approves it. Tell them about your mail to
              ask. Until then you can build lists, designs and drafts and send tests.
            </Trans>
          ) : (
            <Trans>
              This server sends broadcasts for a workspace once its operator approves it. An owner of the workspace can
              ask. Until then you can build lists, designs and drafts and send tests.
            </Trans>
          )}
        </AlertDescription>
        {owner && (
          <AlertAction>
            <Button variant="outline" size="sm" onClick={() => setAsking(true)}>
              <Trans>Ask for approval</Trans>
            </Button>
          </AlertAction>
        )}
        {asking && (
          <Suspense fallback={null}>
            <ApprovalDialog onClose={() => setAsking(false)} />
          </Suspense>
        )}
      </Alert>
    )
  if (s?.status === "approval_requested")
    return (
      <Alert>
        <ClockIcon />
        <AlertDescription>
          <Trans>
            The server’s operator has your request to send broadcasts. You can schedule them once it is approved.
          </Trans>
        </AlertDescription>
      </Alert>
    )
  if (s?.status === "suspended")
    return (
      <Alert variant="destructive">
        <BanIcon />
        <AlertDescription>
          <p>
            <Trans>This workspace may not send broadcasts for now. Running broadcasts are paused.</Trans>
          </p>
          {s.reason && <p>{s.reason}</p>}
        </AlertDescription>
      </Alert>
    )
  return null
}
