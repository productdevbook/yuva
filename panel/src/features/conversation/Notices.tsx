import { Trans } from "@lingui/react/macro"

import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useCurrent } from "@/features/conversation/current"
import { useTrashFacts } from "@/features/conversation/trashFacts"
import { useSession } from "@/lib/session"

function Notice({ action, children }: { action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="shrink-0 px-3 pt-3">
      <Alert>
        <AlertDescription>{children}</AlertDescription>
        {action && <AlertAction>{action}</AlertAction>}
      </Alert>
    </div>
  )
}

export function Notices() {
  const { c, changes, trashed, editable } = useCurrent()
  const { canManage } = useSession()
  const facts = useTrashFacts()
  if (trashed)
    return (
      <Notice
        action={
          canManage && (
            <Button variant="outline" size="xs" onClick={changes.restore} disabled={changes.restoring}>
              <Trans>Restore</Trans>
            </Button>
          )
        }
      >
        <Trans>This conversation is in the Trash and read-only.</Trans> {facts(c)}
      </Notice>
    )
  if (!editable)
    return (
      <Notice>
        <Trans>You can read this mailbox but not change it. Its owner can let you send from it.</Trans>
      </Notice>
    )
  if (!c.spam) return null
  return (
    <Notice
      action={
        <Button variant="outline" size="xs" onClick={() => changes.update({ spam: false })}>
          <Trans>Not spam</Trans>
        </Button>
      }
    >
      <Trans>Marked as spam: never answered automatically.</Trans>
    </Notice>
  )
}
