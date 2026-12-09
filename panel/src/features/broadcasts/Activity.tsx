import { Trans, useLingui } from "@lingui/react/macro"
import { Trash2Icon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Box } from "@/features/broadcasts/Box"
import { useBroadcastActivity, useBroadcastComment } from "@/features/broadcasts/broadcastQueries"
import { useNumber } from "@/features/broadcasts/numbers"
import { MoreButton } from "@/features/inbox/MoreButton"
import type { Broadcast, BroadcastActivity } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useEnumText } from "@/lib/enums"
import { formatDateTime } from "@/lib/format"
import { useSession } from "@/lib/session"
import { memberName, useMemberMap } from "@/lib/workspace"

function useWho() {
  const { t } = useLingui()
  const members = useMemberMap()
  return ({ actor: a }: BroadcastActivity) => {
    if (a.kind === "system") return t`Yuva`
    if (a.kind === "api_key") return a.name || t`A bot`
    const m = a.member_id ? members.get(a.member_id) : undefined
    return m ? memberName(m) : a.name || t`A former teammate`
  }
}

function useWhat() {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const text = useEnumText()
  return (a: BroadcastActivity) => {
    const d = a.detail
    switch (a.kind) {
      case "created":
        return t`created it`
      case "test_sent":
        return t`sent a test`
      case "scheduled": {
        const at = d?.send_at ? formatDateTime(d.send_at, i18n.locale) : ""
        const n = num(d?.recipients ?? 0)
        return d?.send_at ? t`scheduled it for ${at} to ${n} people` : t`scheduled it`
      }
      case "unscheduled":
        return t`moved it back to draft`
      case "paused": {
        const why = d?.reason ? text.pauseReason[d.reason] : ""
        return why ? t`paused it. ${why}` : t`paused it`
      }
      case "resumed":
        return t`resumed it`
      case "cancelled":
        return t`cancelled it`
      case "signoff_requested":
        return t`asked for a sign-off`
      case "signoff_changes_requested":
        return t`asked for changes`
      case "signoff_approved":
        return t`signed it off`
      case "signoff_withdrawn":
        return t`withdrew the sign-off request`
      default:
        return ""
    }
  }
}

export function Activity({ b, className }: { b: Broadcast; className?: string }) {
  const { t, i18n } = useLingui()
  const { membership, canManage } = useSession()
  const query = useBroadcastActivity(b)
  const { add, remove } = useBroadcastComment(b.id)
  const who = useWho()
  const what = useWhat()
  const [confirm, dialog] = useConfirm()
  const [body, setBody] = useState("")
  const text = body.trim()
  const submit = () => text && !add.isPending && add.mutate(text, { onSuccess: () => setBody("") })
  const items = query.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <Box
      id="broadcast-activity"
      title={<Trans>Activity</Trans>}
      note={<Trans>Only your team sees this</Trans>}
      className={className}
    >
      {canManage && (
        <form
          className="flex flex-col items-start gap-2 border-b p-4"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <Textarea
            name="broadcast-comment"
            value={body}
            maxLength={2000}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return
              e.preventDefault()
              submit()
            }}
            placeholder={t`Leave a comment for the team`}
            aria-label={t`Comment on this broadcast`}
          />
          {text && (
            <Button type="submit" variant="outline" size="sm" disabled={add.isPending}>
              <Trans>Comment</Trans>
            </Button>
          )}
        </form>
      )}
      <ul className="flex flex-col divide-y">
        {items.map((a) => (
          <li key={a.id} className="flex gap-2 px-4 py-3 text-sm">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-muted-foreground">
                {a.kind === "comment" ? (
                  <>
                    {who(a)}
                    {a.actor.via && <> · {a.actor.via}</>}
                  </>
                ) : (
                  <>
                    {who(a)} {what(a)}
                  </>
                )}{" "}
                · {formatDateTime(a.created_at, i18n.locale)}
              </span>
              {a.kind === "comment" && (
                <span className="wrap-anywhere whitespace-pre-wrap" dir="auto">
                  {a.body}
                </span>
              )}
              {a.kind === "paused" && a.detail?.detail && (
                <span className="wrap-anywhere text-muted-foreground">{a.detail.detail}</span>
              )}
            </span>
            {a.kind === "comment" && (canManage || a.actor.member_id === membership.member_id) && (
              <IconButton
                size="icon-xs"
                label={t`Delete this comment`}
                disabled={remove.isPending}
                onClick={() =>
                  confirm({
                    title: <Trans>Delete this comment?</Trans>,
                    description: <Trans>It is deleted for the whole team.</Trans>,
                    confirm: <Trans>Delete</Trans>,
                    run: () => remove.mutate(a.id),
                  })
                }
              >
                <Trash2Icon />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
      <MoreButton query={query} />
      <ErrorAlert error={query.error ?? add.error ?? remove.error} className="m-4" />
      {dialog}
    </Box>
  )
}
