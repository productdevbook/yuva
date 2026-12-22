import { Trans, useLingui } from "@lingui/react/macro"
import {
  CheckIcon,
  ChevronDownIcon,
  CircleDotIcon,
  ClockIcon,
  EllipsisIcon,
  FlagIcon,
  InboxIcon,
  MergeIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
  TagIcon,
  Trash2Icon,
  UserRoundIcon,
  UsersRoundIcon,
  XIcon,
} from "lucide-react"
import { Suspense, useState } from "react"

import { IconButton } from "@/components/IconButton"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { BulkFailures } from "@/features/inbox/bulk/BulkFailures"
import {
  AssignItems,
  LabelItems,
  MoreItems,
  MoveItems,
  PriorityItems,
  SnoozeItems,
  SpamItems,
  StatusItems,
  TeamItems,
} from "@/features/inbox/bulk/BulkItems"
import { useBulk } from "@/features/inbox/bulk/useBulk"
import type { Selection } from "@/hooks/use-selection"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { ConversationListItem } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"

const MergeDialog = lazy(() =>
  import("@/features/conversation/merge/MergeDialog").then((m) => ({ default: m.MergeDialog }))
)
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
  const [merging, setMerging] = useState(false)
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
                ...(count > 1 ? { [SHORTCUTS.merge]: () => setMerging(true) } : {}),
              }
            : {}),
        },
    !off
  )
  const menu = (label: React.ReactNode, items: React.ReactNode, icon?: React.ReactNode) => (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={off}
        render={<Button variant="outline" size="sm" className="bg-background max-md:h-10" />}
      >
        {icon}
        {label}
        <ChevronDownIcon data-icon="inline-end" className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-96 w-64 overflow-y-auto">
        {items}
      </DropdownMenuContent>
    </DropdownMenu>
  )
  const total = rows.length
  return (
    <div
      role="toolbar"
      aria-label={t`Selected conversations`}
      className="flex min-h-11 flex-wrap items-center gap-1.5 border-b border-primary/20 bg-team py-1.5 ps-4 pe-2 text-sm"
    >
      <Checkbox
        className="me-1"
        checked={sel.all}
        indeterminate={!sel.all && count > 0}
        onCheckedChange={sel.toggleAll}
        aria-label={t`Select all`}
      />
      <span className="font-medium whitespace-nowrap" aria-live="polite">
        <Trans>{count} selected</Trans>
      </span>
      {count > 0 && (bulk.allUnassigned || bulk.allMine) && (
        <span className="me-1 text-[13px] whitespace-nowrap text-muted-foreground max-sm:hidden">
          {bulk.allUnassigned ? <Trans>all unassigned</Trans> : <Trans>all yours</Trans>}
        </span>
      )}
      {place === "trash" ? (
        canManage && (
          <>
            <Button
              variant="outline"
              size="sm"
              className="bg-background"
              disabled={off}
              onClick={() => void bulk.restore()}
            >
              <RotateCcwIcon data-icon="inline-start" />
              <Trans>Restore</Trans>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="bg-background text-destructive"
              disabled={off}
              onClick={bulk.deleteForever}
            >
              <Trash2Icon data-icon="inline-start" />
              <Trans>Delete for good</Trans>
            </Button>
          </>
        )
      ) : place === "spam" ? (
        <>
          <Button
            variant="outline"
            size="sm"
            className="bg-background"
            disabled={off}
            onClick={() => void bulk.spam(false)}
          >
            <ShieldCheckIcon data-icon="inline-start" />
            <Trans>Not spam</Trans>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={off}
              render={<Button variant="ghost" size="icon-sm" aria-label={t`More actions`} />}
            >
              <EllipsisIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <SpamItems bulk={bulk} />
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      ) : (
        <>
          <Button
            variant="outline"
            size="sm"
            className="bg-background max-md:h-10"
            disabled={off}
            onClick={() => void finish()}
          >
            {bulk.allDone ? <RotateCcwIcon data-icon="inline-start" /> : <CheckIcon data-icon="inline-start" />}
            {bulk.allDone ? <Trans>Reopen</Trans> : <Trans>Done</Trans>}
          </Button>
          {menu(<Trans>Assign</Trans>, <AssignItems bulk={bulk} />, <UserRoundIcon data-icon="inline-start" />)}
          {menu(<Trans>Label</Trans>, <LabelItems bulk={bulk} />, <TagIcon data-icon="inline-start" />)}
          {menu(<Trans>Status</Trans>, <StatusItems bulk={bulk} />, <CircleDotIcon data-icon="inline-start" />)}
          {menu(<Trans>Priority</Trans>, <PriorityItems bulk={bulk} />, <FlagIcon data-icon="inline-start" />)}
          {menu(<Trans>Team</Trans>, <TeamItems bulk={bulk} />, <UsersRoundIcon data-icon="inline-start" />)}
          {menu(<Trans>Snooze</Trans>, <SnoozeItems bulk={bulk} />, <ClockIcon data-icon="inline-start" />)}
          {menu(<Trans>Move</Trans>, <MoveItems bulk={bulk} />, <InboxIcon data-icon="inline-start" />)}
          {count > 1 && (
            <Button
              variant="outline"
              size="sm"
              className="bg-background max-md:h-10"
              disabled={off}
              onClick={() => setMerging(true)}
            >
              <MergeIcon data-icon="inline-start" />
              <Trans>Merge</Trans>
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={off}
              render={<Button variant="ghost" size="icon-sm" className="max-md:size-10" aria-label={t`More actions`} />}
            >
              <EllipsisIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <MoreItems bulk={bulk} onIncident={() => setLinking(true)} />
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
      <span className="flex-1" />
      {!sel.all && total > 0 && (
        <Button variant="link" size="sm" className="px-1" onClick={sel.toggleAll}>
          <Trans>Select all {total}</Trans>
        </Button>
      )}
      <IconButton label={t`Clear the selection`} className="max-md:size-10" onClick={sel.stop}>
        <XIcon />
      </IconButton>
      {bulk.dialog}
      <Suspense fallback={null}>
        {linking && (
          <IncidentDialog ids={bulk.chosen.map((c) => c.id)} onClose={() => setLinking(false)} onDone={sel.stop} />
        )}
        {merging && <MergeDialog chosen={bulk.chosen} onClose={() => setMerging(false)} onDone={sel.stop} />}
      </Suspense>
      {bulk.failures.length > 0 && <BulkFailures failures={bulk.failures} rows={rows} onClose={bulk.clearFailures} />}
    </div>
  )
}
