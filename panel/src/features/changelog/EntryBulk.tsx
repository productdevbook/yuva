import { Trans, useLingui } from "@lingui/react/macro"
import { Trash2Icon } from "lucide-react"

import { SelectionBar } from "@/components/SelectionBar"
import { Button } from "@/components/ui/button"
import { useBulkEntries } from "@/features/changelog/queries"
import type { useBulkRun } from "@/features/public/useBulkRun"
import type { Selection } from "@/hooks/use-selection"
import type { ChangelogEntrySummary } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"

export function EntryBulk({
  rows,
  mayPublish,
  selection,
  run,
}: {
  rows: ChangelogEntrySummary[]
  mayPublish: boolean
  selection: Selection
  run: ReturnType<typeof useBulkRun>
}) {
  const { t } = useLingui()
  const bulk = useBulkEntries()
  const [confirm, dialog] = useConfirm()
  const n = selection.count
  const send = (action: "publish" | "delete") => {
    const groups = new Map<string, string[]>()
    for (const id of selection.chosen) {
      const c = rows.find((e) => e.id === id)?.changelog_id
      if (c) groups.set(c, [...(groups.get(c) ?? []), id])
    }
    bulk.mutate(
      { groups, action },
      { onSuccess: (r) => run.done(r, action === "publish" ? t`Published` : t`Deleted`), onError: run.fail }
    )
  }
  return (
    <SelectionBar selection={selection}>
      {mayPublish && (
        <Button variant="outline" disabled={bulk.isPending} onClick={() => send("publish")}>
          <Trans>Publish</Trans>
        </Button>
      )}
      <Button
        variant="destructive"
        disabled={bulk.isPending}
        onClick={() =>
          confirm({
            title: <Trans>Delete the selected posts ({n})?</Trans>,
            description: <Trans>Every translation is deleted. Broadcasts made from it stay.</Trans>,
            confirm: <Trans>Delete</Trans>,
            run: () => send("delete"),
          })
        }
      >
        <Trash2Icon data-icon="inline-start" />
        <Trans>Delete</Trans>
      </Button>
      {dialog}
    </SelectionBar>
  )
}
