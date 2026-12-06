import { useLingui } from "@lingui/react/macro"

import { Checkbox } from "@/components/ui/checkbox"
import { TableBox } from "@/components/TableBox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { SubscriptionState } from "@/features/broadcasts/lists/SubscriptionState"
import type { Selection } from "@/hooks/use-selection"
import type { Subscription } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"

export function useComponentsText(names: Map<string, string> | undefined) {
  const { t } = useLingui()
  return (s: Subscription) =>
    names && (s.components?.length ? s.components.map((c) => names.get(c) ?? "…").join(", ") : t`All components`)
}

export function SubscriberTable({
  rows,
  names,
  cursorId,
  selection,
  onOpen,
}: {
  rows: Subscription[]
  names?: Map<string, string>
  cursorId: string | null
  selection?: Selection
  onOpen: (id: string) => void
}) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const components = useComponentsText(names)
  return (
    <TableBox>
      <Table aria-label={t`Subscribers`}>
        <TableHeader>
          <TableRow>
            {selection && (
              <TableHead className="w-10">
                <Checkbox
                  aria-label={t`Select all shown`}
                  checked={selection.all}
                  indeterminate={selection.count > 0 && !selection.all}
                  onCheckedChange={selection.toggleAll}
                />
              </TableHead>
            )}
            <TableHead>{t`Person`}</TableHead>
            <TableHead>{t`Status`}</TableHead>
            <TableHead className="hidden md:table-cell">{t`Source`}</TableHead>
            <TableHead className="hidden text-end sm:table-cell">{t`Added`}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((s) => {
            const { email } = s
            const second = components(s) ?? s.contact.name
            return (
              <TableRow
                key={s.id}
                data-row-id={s.id}
                data-state={selection?.has(s.id) ? "selected" : undefined}
                className={cn("relative", cursorId === s.id && "bg-muted")}
              >
                {selection && (
                  <TableCell className="relative z-1">
                    <Checkbox
                      aria-label={t`Select ${email}`}
                      checked={selection.has(s.id)}
                      onCheckedChange={(_, { event }) =>
                        selection.toggle(s.id, event instanceof MouseEvent && event.shiftKey)
                      }
                    />
                  </TableCell>
                )}
                <TableCell>
                  <span className="flex max-w-40 flex-col sm:max-w-80">
                    <button
                      type="button"
                      dir="ltr"
                      className="truncate text-start font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                      onClick={() => onOpen(s.id)}
                    >
                      {email}
                    </button>
                    {second && (
                      <span className="truncate text-muted-foreground" dir="auto">
                        {second}
                      </span>
                    )}
                  </span>
                </TableCell>
                <TableCell>
                  <SubscriptionState state={s.state} />
                </TableCell>
                <TableCell className="hidden md:table-cell">{text.subscriptionSource[s.source]}</TableCell>
                <TableCell className="hidden text-end tabular-nums sm:table-cell">
                  {formatDate(s.created_at, i18n.locale)}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </TableBox>
  )
}
