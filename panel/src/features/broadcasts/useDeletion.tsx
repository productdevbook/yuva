import { Trans } from "@lingui/react/macro"
import { useRouter } from "@hamur/adapter-react"

import { useListAddress } from "@/features/broadcasts/BackToList"
import { useDeleteBroadcast } from "@/features/broadcasts/broadcastQueries"
import type { Broadcast } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { toast } from "@/lib/toast"

export function useDeletion(b: Broadcast) {
  const { navigate } = useRouter()
  const errorText = useErrorText()
  const remove = useDeleteBroadcast()
  const [confirm, dialog] = useConfirm()
  const back = useListAddress(b.kind === "triggered")
  const name = b.name
  const ask = () =>
    confirm({
      title: <Trans>Delete “{name}”?</Trans>,
      description: (
        <Trans>Its report and the list of recipients are deleted. Conversations opened by replies stay.</Trans>
      ),
      confirm: <Trans>Delete</Trans>,
      run: () => remove.mutate(b.id, { onSuccess: () => void navigate(back), onError: (e) => toast(errorText(e)) }),
    })
  return [ask, dialog] as const
}
