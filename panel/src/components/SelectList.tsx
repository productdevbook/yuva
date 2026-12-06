import { Trans, useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"
import { useRef } from "react"

import { IconButton } from "@/components/IconButton"
import type { Removal } from "@/components/RemoveButton"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { useListCursor } from "@/features/inbox/listCursor"
import { useSelection } from "@/hooks/use-selection"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { usePageActions } from "@/lib/pageActions"
import { SHORTCUTS } from "@/lib/shortcuts"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

export type SelectRow = {
  id: string
  name: string
  text?: React.ReactNode
  end?: React.ReactNode
  icon?: React.ReactNode
  fixed?: boolean
}

type Bulk = Removal

export function SelectList({
  label,
  rows,
  onOpen,
  remove,
  other,
  keys = true,
}: {
  label: string
  rows: SelectRow[]
  onOpen?: (id: string) => void
  remove?: Bulk
  other?: Bulk & { label: string }
  keys?: boolean
}) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const scroller = useRef<HTMLDivElement>(null)
  const selection = useSelection(remove ? rows.filter((r) => !r.fixed).map((r) => r.id) : [], label)
  const { cursorId } = useListCursor(rows, null, (id) => onOpen?.(id), keys && !!onOpen, scroller, true, true)
  const [confirm, dialog] = useConfirm()
  const n = selection.count
  const removeLabel = remove?.label ?? t`Delete`
  const ask = (what: string, bulk?: Bulk) =>
    bulk &&
    n > 0 &&
    confirm({
      title: `${what} (${n})`,
      description: bulk.description,
      confirm: what,
      run: () => {
        void Promise.allSettled(selection.chosen.map(bulk.run)).then((results) => {
          const failed = results.filter((r) => r.status === "rejected")
          const count = failed.length
          if (count > 0) toast(`${t`${count} could not be changed`}: ${errorText(failed[0].reason)}`)
          selection.stop()
        })
      },
    })
  usePageActions({
    title: label,
    actions:
      remove && keys
        ? [
            {
              id: "select-row",
              label: t`Select the row under the cursor`,
              keys: SHORTCUTS.select,
              run: () => cursorId && !rows.find((r) => r.id === cursorId)?.fixed && selection.toggle(cursorId),
            },
            {
              id: "delete-rows",
              label: t`Delete the selected`,
              keys: SHORTCUTS.deleteForever,
              run: () => ask(removeLabel, remove),
            },
          ]
        : [],
  })
  return (
    <div ref={scroller} className="flex flex-col">
      {n > 0 && (
        <div className="flex items-center gap-2 pb-2">
          <span className="me-2 text-sm font-medium">
            <Trans>{n} selected</Trans>
          </span>
          {other && (
            <Button variant="outline" size="sm" onClick={() => ask(other.label, other)}>
              {other.label}
            </Button>
          )}
          <Button variant="destructive" size="sm" onClick={() => ask(removeLabel, remove)}>
            {removeLabel}
          </Button>
          <IconButton label={t`Clear the selection`} onClick={selection.stop}>
            <XIcon />
          </IconButton>
        </div>
      )}
      <ul aria-label={label} className="overflow-hidden rounded-lg border text-sm">
        {rows.map((r) => (
          <li
            key={r.id}
            data-row-id={r.id}
            className={cn(
              "flex items-center gap-3 border-b px-4 py-3 last:border-b-0",
              (cursorId === r.id || selection.has(r.id)) && "bg-muted"
            )}
          >
            {remove && (
              <Checkbox
                aria-label={t`Select ${r.name}`}
                disabled={r.fixed}
                checked={selection.has(r.id)}
                onCheckedChange={(_, { event }) =>
                  selection.toggle(r.id, event instanceof MouseEvent && event.shiftKey)
                }
              />
            )}
            {r.icon}
            <span className="flex min-w-0 flex-1 flex-col">
              {onOpen ? (
                <button
                  type="button"
                  className="truncate text-start font-medium outline-none hover:underline focus-visible:underline"
                  onClick={() => onOpen(r.id)}
                >
                  {r.name}
                </button>
              ) : (
                <span className="truncate font-medium">{r.name}</span>
              )}
              {r.text && (
                <span className="truncate text-muted-foreground" dir="auto">
                  {r.text}
                </span>
              )}
            </span>
            {r.end}
          </li>
        ))}
      </ul>
      {dialog}
    </div>
  )
}
