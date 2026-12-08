import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, SendIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Box } from "@/features/broadcasts/Box"
import { Checklist } from "@/features/broadcasts/Checklist"
import type { Spot } from "@/features/broadcasts/review"
import type { Broadcast, BroadcastReview } from "@/lib/api"
import { formatRelative } from "@/lib/format"

export function Part({
  title,
  text,
  children,
}: {
  title: React.ReactNode
  text?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Box title={title}>
      <div className="flex flex-col gap-4 p-4">
        {text && <p className="-mt-1 text-sm text-muted-foreground">{text}</p>}
        {children}
      </div>
    </Box>
  )
}

export function BeforeYouSend({
  b,
  review,
  onFix,
}: {
  b: Broadcast
  review: BroadcastReview
  onFix: (spot: Spot) => void
}) {
  const warnings = review.items.filter((it) => it.status === "warning").length
  const blocks = review.items.filter((it) => it.status === "blocking").length
  const passed = review.items.filter((it) => it.status === "ok").length
  return (
    <Box
      title={<Trans>Before you send</Trans>}
      actions={
        <>
          {blocks > 0 && (
            <Badge variant="outline" className="border-late/40 text-late">
              <Plural value={blocks} one="# to fix" other="# to fix" />
            </Badge>
          )}
          {warnings > 0 && (
            <Badge variant="outline" className="border-warn/40 text-warn">
              <Plural value={warnings} one="# warning" other="# warnings" />
            </Badge>
          )}
          {passed > 0 && (
            <Badge variant="outline" className="border-good/40 text-good">
              <CircleCheckIcon />
              <Plural value={passed} one="# check passed" other="# checks passed" />
            </Badge>
          )}
        </>
      }
      foot={
        blocks === 0 && (
          <p>
            <Trans>Nothing blocks it; warnings do not stop sending.</Trans>
          </p>
        )
      }
    >
      <div className="p-4">
        <Checklist b={b} review={review} onFix={onFix} />
      </div>
    </Box>
  )
}

export function TestBox({ b, onOpen }: { b: Broadcast; onOpen: () => void }) {
  const { i18n } = useLingui()
  const last = b.last_test_at && formatRelative(b.last_test_at, i18n.locale)
  return (
    <Box
      title={<Trans>Send a test</Trans>}
      foot={
        <>
          <span className="me-auto">{last ? <Trans>Last test {last}</Trans> : <Trans>No test sent yet.</Trans>}</span>
          <Button variant="outline" onClick={onOpen} title="t">
            <SendIcon data-icon="inline-start" />
            <Trans>Send a test</Trans>
          </Button>
        </>
      }
    >
      <p className="p-4 text-sm text-muted-foreground">
        <Trans>
          Tests go only to members of the workspace, at most five at a time, with [Test] before the subject.
        </Trans>
      </p>
    </Box>
  )
}
