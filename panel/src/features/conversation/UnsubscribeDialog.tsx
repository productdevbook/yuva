import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import { useCurrent } from "@/features/conversation/current"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { useWho } from "@/features/conversation/messages/parts"
import { LeaveLink } from "@/features/conversation/messages/Unsubscribe"
import { useUnsubscribe } from "@/features/conversation/queries"
import type { Message } from "@/lib/api"
import { toast } from "@/lib/toast"

export function UnsubscribeDialog({ m, ctx, onClose }: { m: Message; ctx: ThreadContext; onClose: () => void }) {
  const { t } = useLingui()
  const { name } = useCurrent()
  const sender = useWho(m, ctx, name)
  const address = m.email?.from || sender
  const leave = useUnsubscribe()
  const u = m.email?.unsubscribe
  return (
    <PanelDialog
      title={<Trans>Unsubscribe from {sender}?</Trans>}
      description={
        <Trans>
          Yuva asks the mailing list of {address} to stop writing to this mailbox. To get its mail again, you have to
          subscribe at the sender.
        </Trans>
      }
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (leave.isPending) return
          leave.mutate(m, {
            onSuccess: () => {
              toast(t`Unsubscribed from the sender’s mailing list`)
              onClose()
            },
          })
        }}
      >
        <ErrorAlert error={leave.error} />
        {leave.error && u && <LeaveLink unsubscribe={u} />}
        <SubmitRow
          submit={<Trans context="leave a sender's mailing list">Unsubscribe</Trans>}
          busy={leave.isPending}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
