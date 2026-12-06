import { Trans, useLingui } from "@lingui/react/macro"

import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useCounts, useEmptyTrash } from "@/features/inbox/queries"
import { ApiError } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { toast } from "@/lib/toast"

export function EmptyTrash() {
  const { t } = useLingui()
  const errorText = useErrorText()
  const [confirm, dialog] = useConfirm()
  const empty = useEmptyTrash()
  const count = useCounts().data?.trash ?? 0
  const ask = (n: number, changed = false) =>
    confirm({
      title: changed ? <Trans>The Trash changed. It now holds {n}.</Trans> : <Trans>Empty the Trash?</Trans>,
      description: (
        <Trans>
          Every conversation in the Trash that you may delete ({n}) is deleted at once with its messages and files, in
          conversation and mail inboxes alike. This cannot be undone.
        </Trans>
      ),
      confirm: <Trans>Empty the Trash</Trans>,
      run: () =>
        empty.mutate(n, {
          onSuccess: (r) => toast(t`Emptying the Trash: ${r.count} are being deleted`),
          onError: (e) => {
            const now =
              e instanceof ApiError && e.code === "count_changed" ? (e.body as { count?: number }).count : null
            if (now) ask(Number(now), true)
            else toast(errorText(e))
          },
        }),
    })
  if (count === 0) return dialog
  return (
    <div className="px-3 pb-2">
      <Alert>
        <AlertDescription>
          <Trans>{count} in the Trash across your inboxes. They are deleted for good after 30 days.</Trans>
        </AlertDescription>
        <AlertAction>
          <Button variant="outline" size="xs" onClick={() => ask(count)} disabled={empty.isPending}>
            <Trans>Empty the Trash</Trans>
          </Button>
        </AlertAction>
      </Alert>
      {dialog}
    </div>
  )
}
