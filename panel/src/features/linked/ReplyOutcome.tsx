import { Trans, useLingui } from "@lingui/react/macro"
import { RefreshCwIcon, XIcon } from "lucide-react"
import { useEffect } from "react"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item"
import { Progress } from "@/components/ui/progress"
import { useContact } from "@/features/contact/queries"
import { useConversation } from "@/features/conversation/queries"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useReplyCounts, useReplyOutcomes, type LinkSubject } from "@/features/linked/queries"

function Missed({
  id,
  outcome,
  reason,
  subject,
}: {
  id: string
  outcome: "skipped" | "failed"
  reason?: string
  subject: LinkSubject
}) {
  const { t } = useLingui()
  const conversation = useConversation(id)
  const contact = useContact(conversation.data?.contact_id).data
  const skipped: Record<string, string> = {
    closed: t`It was closed before its turn.`,
    unlinked: subject.kind === "idea" ? t`It was unlinked from the idea.` : t`It was unlinked from the incident.`,
    conversation_deleted: t`It was deleted.`,
    revoked: t`Your access ended before it was sent.`,
  }
  const why =
    outcome === "skipped"
      ? (skipped[reason ?? ""] ?? t`It was skipped.`)
      : reason === "gave_up"
        ? t`Sending kept failing, so Yuva gave up.`
        : reason
          ? t`Sending failed: ${reason}`
          : t`Sending failed.`
  return (
    <Item size="xs" role="listitem" className="px-0">
      <ItemContent>
        <ItemTitle>
          <Link to={`/inbox/${id}`} className="underline-offset-4 hover:underline">
            {contact?.name || contact?.emails[0] || conversation.data?.subject || t`A conversation`}
          </Link>
        </ItemTitle>
        <ItemDescription className={outcome === "failed" ? "text-late" : undefined}>{why}</ItemDescription>
      </ItemContent>
    </Item>
  )
}

export function ReplyOutcome({
  subject,
  replyId,
  changedAt,
  onDismiss,
}: {
  subject: LinkSubject
  replyId: string
  changedAt: number
  onDismiss: () => void
}) {
  const { t } = useLingui()
  const { data, error, refetch, isFetching } = useReplyCounts(subject, replyId)
  const counts = data?.counts
  const waiting = !!counts && counts.pending > 0
  const missed = counts ? counts.skipped + counts.failed : 0
  const outcomes = useReplyOutcomes(subject, replyId, !!counts && !waiting && missed > 0)
  useEffect(() => {
    if (waiting) void refetch()
  }, [changedAt, waiting, refetch])
  if (!counts) return <ErrorAlert error={error} />
  const { sent, pending, skipped, failed } = counts
  const total = sent + pending + missed
  const rows = outcomes.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <Item variant="outline" role="status" className="flex-wrap">
      <ItemContent>
        <ItemTitle>{waiting ? <Trans>Sending the reply</Trans> : <Trans>The reply was sent</Trans>}</ItemTitle>
        <ItemDescription className="tabular-nums">
          {[
            t`Sent: ${sent}`,
            pending > 0 && t`Waiting: ${pending}`,
            skipped > 0 && t`Skipped: ${skipped}`,
            failed > 0 && t`Failed: ${failed}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        {waiting ? (
          <IconButton label={t`Refresh`} disabled={isFetching} onClick={() => void refetch()}>
            <RefreshCwIcon />
          </IconButton>
        ) : (
          <IconButton label={t`Dismiss`} onClick={onDismiss}>
            <XIcon />
          </IconButton>
        )}
      </ItemActions>
      {waiting && <Progress aria-label={t`Reply progress`} value={total ? ((total - pending) / total) * 100 : 0} />}
      {missed > 0 && !waiting && (
        <ItemGroup className="w-full gap-0!">
          {rows.map(({ conversation_id: id, outcome, reason }) =>
            outcome === "skipped" || outcome === "failed" ? (
              <Missed key={id} id={id} outcome={outcome} reason={reason} subject={subject} />
            ) : null
          )}
          <MoreButton query={outcomes} />
        </ItemGroup>
      )}
      <ErrorAlert error={error ?? outcomes.error} />
    </Item>
  )
}
