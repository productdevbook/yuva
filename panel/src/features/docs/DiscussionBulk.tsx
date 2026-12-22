import { Trans, useLingui } from "@lingui/react/macro"

import { ListBulk } from "@/components/List"
import { Button } from "@/components/ui/button"
import { useBulkDiscussions } from "@/features/discussions/queries"
import type { useBulkRun } from "@/features/public/useBulkRun"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Selection } from "@/hooks/use-selection"
import type { Discussion } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useSession } from "@/lib/session"

export function DiscussionBulk({
  rows,
  selection,
  run,
}: {
  rows: Discussion[]
  selection: Selection
  run: ReturnType<typeof useBulkRun>
}) {
  const { t } = useLingui()
  const { canManage, membership } = useSession()
  const bulk = useBulkDiscussions()
  const [confirm, dialog] = useConfirm()
  const ids = selection.chosen
  const n = selection.count
  useHotkeys({ Escape: selection.stop })
  const chosen = rows.filter((d) => selection.has(d.id))
  const mine = chosen.every((d) => d.author.member_id === membership.member_id)
  const send = (action: "spam" | "delete", done: string) =>
    bulk.mutate({ ids, action }, { onSuccess: (r) => run.done(r, done), onError: run.fail })
  const hide = () =>
    bulk.mutate(
      { ids, action: "hide" },
      {
        onSuccess: (r) => {
          const back = chosen.filter((d) => d.state === "published" && r.succeeded.includes(d.id)).map((d) => d.id)
          run.done(
            r,
            t`Hidden`,
            back.length > 0 ? () => bulk.mutate({ ids: back, action: "unhide" }, { onError: run.fail }) : undefined
          )
        },
        onError: run.fail,
      }
    )
  return (
    <ListBulk selection={selection}>
      {canManage && (
        <>
          <Button variant="outline" size="sm" disabled={bulk.isPending} onClick={hide}>
            <Trans>Hide</Trans>
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={bulk.isPending}
            onClick={() =>
              confirm({
                title: <Trans>Mark the selected discussions as spam ({n})?</Trans>,
                description: (
                  <Trans>
                    They are hidden with every other post of their authors still waiting for approval, and the authors’
                    later posts always wait for a member.
                  </Trans>
                ),
                confirm: <Trans>Mark as spam</Trans>,
                run: () => send("spam", t`Marked as spam`),
              })
            }
          >
            <Trans>Mark as spam</Trans>
          </Button>
        </>
      )}
      {mine && (
        <Button
          variant="destructive"
          size="sm"
          disabled={bulk.isPending}
          onClick={() =>
            confirm({
              title: <Trans>Delete the selected discussions ({n})?</Trans>,
              description: <Trans>A deleted post cannot be brought back.</Trans>,
              confirm: <Trans>Delete</Trans>,
              run: () => send("delete", t`Deleted`),
            })
          }
        >
          <Trans>Delete</Trans>
        </Button>
      )}
      {dialog}
    </ListBulk>
  )
}
