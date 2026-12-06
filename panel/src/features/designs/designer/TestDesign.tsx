import { Trans } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { PickSelect } from "@/components/PickSelect"
import { SubmitRow } from "@/components/SubmitRow"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import { useBroadcasts, useCreateBroadcast } from "@/features/broadcasts/broadcastQueries"
import { useReadySender } from "@/features/broadcasts/sender"
import { TestForm } from "@/features/broadcasts/TestForm"
import type { DesignState } from "@/features/designs/designer/history"
import { useInboxes } from "@/lib/workspace"

type Props = { designId: string; state: DesignState; onClose: () => void }

function MakeDraft({ designId, state, onClose }: Props) {
  const inboxes = useInboxes().data ?? []
  const [picked, setPicked] = useState("")
  const inbox = state.inbox_id ?? (picked || (inboxes[0]?.id ?? ""))
  const sender = useReadySender(inbox)
  const create = useCreateBroadcast()
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        create.mutate({
          inbox_id: inbox,
          channel_id: sender?.id,
          name: state.name,
          subject: state.name,
          design_id: designId,
        })
      }}
    >
      <p className="text-sm text-muted-foreground">
        <Trans>
          A test goes out through a draft broadcast, and none uses this design yet. The draft reaches nobody else until
          you review and send it.
        </Trans>
      </p>
      {!state.inbox_id && inboxes.length > 1 && (
        <Field>
          <FieldLabel htmlFor="test-inbox">
            <Trans>Inbox</Trans>
          </FieldLabel>
          <PickSelect id="test-inbox" value={inbox} options={inboxes.map((i) => [i.id, i.name])} onChange={setPicked} />
          <FieldDescription>
            <Trans>The test is sent from this inbox.</Trans>
          </FieldDescription>
        </Field>
      )}
      <ErrorAlert error={create.error} />
      <SubmitRow submit={<Trans>Make a draft</Trans>} busy={create.isPending} ready={!!inbox} onCancel={onClose} />
    </form>
  )
}

export function TestDesign(props: Props) {
  const drafts = useBroadcasts("", ["draft"])
  const draft = drafts.data?.pages.flatMap((p) => p.items).find((b) => b.design_id === props.designId)
  return (
    <PanelDialog title={<Trans>Send a test</Trans>} onClose={props.onClose}>
      <ErrorAlert error={drafts.error} />
      {drafts.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : draft ? (
        <TestForm b={draft} onClose={props.onClose} />
      ) : (
        !drafts.error && <MakeDraft {...props} />
      )}
    </PanelDialog>
  )
}
