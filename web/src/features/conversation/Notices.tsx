import { Trans } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"
import { column } from "@/features/conversation/column"
import { useCurrent } from "@/features/conversation/current"
import { useTrashFacts } from "@/features/conversation/Trash"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

function Line({ testId, children, action }: { testId: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div role="status" className="shrink-0 border-b border-hairline pe-gutter" data-testid={testId}>
      <div className={cn(column, "flex items-center gap-3 py-2 text-small text-fg2")}>
        <span className="min-w-0 flex-1">{children}</span>
        {action}
      </div>
    </div>
  )
}

export function Notices() {
  const { c, changes, trashed, editable } = useCurrent()
  const { canManage } = useSession()
  const facts = useTrashFacts(c)
  if (trashed)
    return (
      <Line
        testId="trash-banner"
        action={
          canManage && (
            <Button
              variant="line"
              size="bar-tall"
              onClick={changes.restore}
              disabled={changes.restoring}
              data-testid="restore-conversation"
            >
              <Trans>Restore</Trans>
            </Button>
          )
        }
      >
        <Trans>This conversation is in the Trash and read-only.</Trans>{" "}
        <span className="text-muted-foreground">{[facts.deleted, facts.until].filter(Boolean).join(". ")}</span>
      </Line>
    )
  if (!editable)
    return (
      <Line testId="mail-read-only">
        <Trans>You can read this mailbox but not change it. Its owner can let you send from it.</Trans>
      </Line>
    )
  if (!c.spam) return null
  return (
    <Line
      testId="spam-banner"
      action={
        <Button variant="line" size="bar-tall" onClick={() => changes.update({ spam: false })}>
          <Trans>Not spam</Trans>
        </Button>
      }
    >
      <Trans>Marked as spam: never answered automatically.</Trans>
    </Line>
  )
}
