import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, EllipsisIcon, RotateCcwIcon, ShieldCheckIcon, Trash2Icon, XIcon } from "lucide-react"
import { lazy, Suspense, useState } from "react"

import { IconButton } from "@/components/IconButton"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { BulkFailures } from "@/features/inbox/bulk/BulkFailures"
import { BulkItems } from "@/features/inbox/bulk/BulkItems"
import { useBulk } from "@/features/inbox/bulk/useBulk"
import type { Selection } from "@/hooks/use-selection"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { ConversationListItem } from "@/lib/api"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"

const IncidentDialog = lazy(() =>
  import("@/features/linking/IncidentDialog").then((m) => ({ default: m.IncidentDialog }))
)

export function BulkBar({
  rows,
  sel,
  place,
}: {
  rows: ConversationListItem[]
  sel: Selection
  place: "list" | "spam" | "trash"
}) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const bulk = useBulk(rows, sel)
  const [linking, setLinking] = useState(false)
  const { count } = sel
  const off = count === 0 || bulk.busy
  const finish = bulk.allDone ? bulk.reopen : bulk.done
  useHotkeys(
    place === "trash"
      ? canManage
        ? { [SHORTCUTS.restore]: () => void bulk.restore(), [SHORTCUTS.deleteForever]: bulk.deleteForever }
        : {}
      : {
          [SHORTCUTS.spam]: () => void bulk.spam(place !== "spam"),
          ...(canManage ? { [SHORTCUTS.trash]: bulk.trash } : {}),
          ...(place === "list"
            ? {
                [SHORTCUTS.close]: () => void finish(),
                [SHORTCUTS.unread]: bulk.read,
                [SHORTCUTS.hand]: () => void bulk.assignToMe(),
                [SHORTCUTS.linkSelected]: () => setLinking(true),
              }
            : {}),
        },
    !off
  )
  return (
    <div role="toolbar" aria-label={t`Selected conversations`} className="flex h-8 items-center gap-1">
      <Checkbox
        className="mx-2"
        checked={sel.all}
        indeterminate={!sel.all && count > 0}
        onCheckedChange={sel.toggleAll}
        aria-label={t`Select all`}
      />
      <span className="min-w-0 flex-1 truncate" aria-live="polite">
        <Trans>{count} selected</Trans>
      </span>
      {place === "trash" ? (
        canManage && (
          <>
            <IconButton label={t`Restore`} disabled={off} onClick={() => void bulk.restore()}>
              <RotateCcwIcon />
            </IconButton>
            <IconButton label={t`Delete for good`} disabled={off} onClick={bulk.deleteForever}>
              <Trash2Icon />
            </IconButton>
          </>
        )
      ) : (
        <>
          {place === "spam" ? (
            <IconButton label={t`Not spam`} disabled={off} onClick={() => void bulk.spam(false)}>
              <ShieldCheckIcon />
            </IconButton>
          ) : (
            <IconButton label={bulk.allDone ? t`Reopen` : t`Done`} disabled={off} onClick={() => void finish()}>
              {bulk.allDone ? <RotateCcwIcon /> : <CheckIcon />}
            </IconButton>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={off}
              render={<Button variant="ghost" size="icon-sm" aria-label={t`More actions`} />}
            >
              <EllipsisIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <BulkItems bulk={bulk} spam={place === "spam"} onIncident={() => setLinking(true)} />
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
      <IconButton label={t`Clear the selection`} onClick={sel.stop}>
        <XIcon />
      </IconButton>
      {bulk.dialog}
      {linking && (
        <Suspense fallback={null}>
          <IncidentDialog ids={bulk.chosen.map((c) => c.id)} onClose={() => setLinking(false)} onDone={sel.stop} />
        </Suspense>
      )}
      {bulk.failures.length > 0 && <BulkFailures failures={bulk.failures} rows={rows} onClose={bulk.clearFailures} />}
    </div>
  )
}
