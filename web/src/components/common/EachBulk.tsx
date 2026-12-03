import { useState } from "react"

import { BulkBar, type BulkAction } from "@/components/common/BulkBar"
import { useBulkReport } from "@/components/common/BulkReport"
import { useConfirm } from "@/components/common/ConfirmDialog"
import { useErrorText } from "@/components/common/text"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Selection } from "@/hooks/use-selection"
import type { BulkFailure } from "@/lib/api"

type EachAction = {
  key: string
  label: React.ReactNode
  title: string
  icon?: React.ReactNode
  bad?: boolean
  hotkey?: string
  deletes?: boolean
  confirm?: { title: React.ReactNode; description?: React.ReactNode; confirm: React.ReactNode }
  run: (id: string) => Promise<unknown>
  after?: () => void
}

async function runEach(ids: string[], run: (id: string) => Promise<unknown>, errorText: (e: unknown) => string) {
  const outcomes = await Promise.allSettled(ids.map(run))
  const succeeded: string[] = []
  const failed: BulkFailure[] = []
  outcomes.forEach((o, n) => {
    if (o.status === "fulfilled") succeeded.push(ids[n])
    else {
      const status = (o.reason as { status?: number }).status ?? 0
      failed.push({ id: ids[n], status, code: "failed", detail: errorText(o.reason) })
    }
  })
  return { succeeded, failed }
}

export function EachBulkBar({
  selection,
  name,
  actions,
  placement = "dock",
}: {
  selection: Selection
  name: (id: string) => string
  actions: EachAction[]
  placement?: "dock" | "sticky"
}) {
  const errorText = useErrorText()
  const [confirm, confirmDialog] = useConfirm()
  const [report, reportDialog, showDeleted] = useBulkReport()
  const [busy, setBusy] = useState(false)
  const n = selection.count
  const go = async (a: EachAction) => {
    const ids = [...selection.chosen]
    if (ids.length === 0) return
    setBusy(true)
    const r = await runEach(ids, a.run, errorText)
    setBusy(false)
    if (a.deletes) showDeleted(r.succeeded.length, r.failed, name)
    else report(r, name)
    selection.stop()
    a.after?.()
  }
  const ask = (a: EachAction) => {
    if (!a.confirm || selection.count === 0) return void go(a)
    confirm({ ...a.confirm, run: () => void go(a) })
  }
  useHotkeys(
    Object.fromEntries(actions.filter((a) => a.hotkey).map((a) => [a.hotkey as string, () => ask(a)])),
    n > 0 && !busy
  )
  return (
    <>
      <BulkBar
        selection={selection}
        busy={busy}
        placement={placement}
        actions={actions.map((a): BulkAction => ({
          key: a.key,
          label: a.label,
          icon: a.icon,
          bad: a.bad,
          disabled: n === 0 || busy,
          onClick: () => ask(a),
          title: a.title,
          testId: `bulk-${a.key}`,
        }))}
      />
      {confirmDialog}
      {reportDialog}
    </>
  )
}
