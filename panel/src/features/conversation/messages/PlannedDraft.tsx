import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { useLaterTime } from "@/components/useLaterTime"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Formatted, isFormatted } from "@/features/conversation/messages/Formatted"
import { Said } from "@/features/conversation/messages/Said"
import { useDraftActions } from "@/features/conversation/queries"
import type { Message } from "@/lib/api"
import { formatWhen } from "@/lib/format"

export function PlannedDraft({
  m,
  timing,
  onTiming,
  onEdit,
  onCancel,
}: {
  m: Message
  timing: boolean
  onTiming: (open: boolean) => void
  onEdit: () => void
  onCancel: () => void
}) {
  const { t, i18n } = useLingui()
  const { send, discard, reschedule } = useDraftActions()
  const busy = send.isPending || discard.isPending || reschedule.isPending
  const when = m.scheduled_at ? formatWhen(m.scheduled_at, i18n.locale) : ""
  const failed = !m.scheduled_at
  const later = useLaterTime({
    title: <Trans>Change the time</Trans>,
    confirm: <Trans>Reschedule</Trans>,
    initial: m.scheduled_at ? new Date(m.scheduled_at) : undefined,
    onPick: (at) => reschedule.mutate({ m, at }),
  })
  return (
    <Said
      id={m.id}
      team
      tint={failed ? "failed" : "draft"}
      who={failed ? <Trans>Could not be sent</Trans> : <Trans>Scheduled for {when}</Trans>}
      text={isFormatted(m) ? <Formatted m={m} /> : m.body}
      footer={[m.draft_to_address && `${t`To`} ${m.draft_to_address}`, failed && m.send_error?.detail]
        .filter(Boolean)
        .join(" · ")}
    >
      <div data-slot="draft-actions" className="flex flex-wrap justify-end gap-2">
        {failed ? (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => discard.mutate(m)}>
            <Trans>Discard</Trans>
          </Button>
        ) : (
          <>
            <Button variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
              <Trans>Cancel schedule</Trans>
            </Button>
            <DropdownMenu open={timing} onOpenChange={onTiming}>
              <DropdownMenuTrigger render={<Button variant="outline" size="sm" disabled={busy} />}>
                <Trans>Change time</Trans>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                {later.items}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
        <Button variant="outline" size="sm" disabled={busy} onClick={onEdit}>
          <Trans>Edit</Trans>
        </Button>
        {failed && (
          <Button size="sm" disabled={busy} onClick={() => send.mutate(m)}>
            <Trans>Send again</Trans>
          </Button>
        )}
      </div>
      {later.dialog}
      <ErrorAlert error={send.error ?? discard.error ?? reschedule.error} />
    </Said>
  )
}
