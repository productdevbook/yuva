import { Trans, useLingui } from "@lingui/react/macro"
import { AlarmClockIcon, CheckCheckIcon, CheckIcon, ChevronDownIcon, InboxIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { MenuButton } from "@/components/MenuButton"
import { SelectionBar } from "@/components/SelectionBar"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import type { FeedAddress } from "@/features/notifications/feedAddress"
import type { FeedChange } from "@/features/notifications/feedState"
import { REASONS, useReasonNames } from "@/features/notifications/feedText"
import { FeedSnoozeMenu } from "@/features/notifications/FeedSnooze"
import type { FeedItem } from "@/features/notifications/queries"
import type { Selection } from "@/hooks/use-selection"
import type { Product } from "@/lib/products"
import { cn } from "@/lib/utils"

function Segment({ to, on, children }: { to: string; on: boolean; children: React.ReactNode }) {
  return (
    <Link
      to={to}
      aria-current={on ? "page" : undefined}
      className={cn(
        "flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:h-10",
        on ? "border bg-background font-medium shadow-xs" : "text-muted-foreground hover:text-foreground"
      )}
    >
      {children}
    </Link>
  )
}

function Pick({
  label,
  value,
  options,
  onPick,
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  onPick: (value: string) => void
}) {
  const shown = options.find((o) => o.value === value)
  return (
    <MenuButton
      align="end"
      className="w-56"
      button={
        <Button variant="ghost" size="sm">
          {value ? shown?.label : label}
          <ChevronDownIcon data-icon="inline-end" />
        </Button>
      }
    >
      <DropdownMenuRadioGroup value={value} onValueChange={(v) => onPick(String(v))}>
        {options.map((o) => (
          <DropdownMenuRadioItem closeOnClick key={o.value} value={o.value}>
            {o.label}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </MenuButton>
  )
}

function Count({ n }: { n: number }) {
  return <span className="rounded-full bg-foreground/5 px-1.5 text-xs leading-5 font-medium tabular-nums">{n}</span>
}

export function FeedToolbar({
  address,
  left,
  total,
  chosen,
  change,
  snoozing,
  onSnoozing,
  selection,
  grouped,
  onGrouped,
  products,
  onMarkSelected,
  onGo,
}: {
  address: FeedAddress
  left: number
  total: number | undefined
  chosen: FeedItem[]
  change: FeedChange
  snoozing: boolean
  onSnoozing: (open: boolean) => void
  selection: Selection
  grouped: boolean
  onGrouped: (on: boolean) => void
  products: Product[]
  onMarkSelected: () => void
  onGo: (to: string) => void
}) {
  const { t } = useLingui()
  const reasons = useReasonNames()
  const all = (
    <span className="grid size-10 shrink-0 place-items-center max-md:-ms-2.5 md:-ms-2.5">
      <Checkbox
        aria-label={t`Select all shown`}
        checked={selection.all}
        indeterminate={selection.count > 0 && !selection.all}
        onCheckedChange={selection.toggleAll}
      />
    </span>
  )
  if (selection.count > 0)
    return (
      <div className="flex min-h-12 items-center gap-1 border-b bg-band px-4 py-1">
        {all}
        <SelectionBar selection={selection}>
          {chosen.some((i) => !i.read) && (
            <Button variant="outline" size="sm" className="max-md:h-10" onClick={onMarkSelected}>
              <CheckCheckIcon data-icon="inline-start" />
              <Trans>Mark as read</Trans>
            </Button>
          )}
          <FeedSnoozeMenu
            items={chosen}
            change={change}
            align="start"
            open={snoozing}
            onOpenChange={onSnoozing}
            button={
              <Button variant="outline" size="sm" className="max-md:h-10">
                <AlarmClockIcon data-icon="inline-start" />
                <Trans>Snooze</Trans>
              </Button>
            }
          />
          {address.state === "done" ? (
            <Button
              variant="outline"
              size="sm"
              className="max-md:h-10"
              onClick={() => void change.toInbox(chosen).then(selection.stop)}
            >
              <InboxIcon data-icon="inline-start" />
              <Trans>Move to the inbox</Trans>
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="max-md:h-10"
              onClick={() => void change.done(chosen).then(selection.stop)}
            >
              <CheckIcon data-icon="inline-start" />
              <Trans>Done</Trans>
            </Button>
          )}
        </SelectionBar>
      </div>
    )
  return (
    <div className="flex min-h-12 flex-wrap items-center gap-x-2 gap-y-1 border-b bg-band px-4 py-1">
      {all}
      <Segment to={address.at({ unread: false })} on={!address.unread}>
        <Trans>All</Trans>
        {!address.unread && total !== undefined && total > 0 && <Count n={total} />}
      </Segment>
      {address.state === "inbox" && (
        <Segment to={address.at({ unread: true })} on={address.unread}>
          <Trans>Unread</Trans>
          {(address.unread ? (total ?? 0) : left) > 0 && <Count n={address.unread ? (total ?? 0) : left} />}
        </Segment>
      )}
      <span className="flex-1" />
      <Label className="flex h-8 items-center gap-2 text-sm font-normal max-md:h-10">
        <Switch checked={grouped} onCheckedChange={onGrouped} />
        <span className="max-sm:hidden">
          <Trans>Group by conversation</Trans>
        </span>
        <span className="sm:hidden">
          <Trans>Group</Trans>
        </span>
      </Label>
      <span className="flex items-center max-md:hidden">
        <Pick
          label={t`Type`}
          value={address.show === "all" ? "" : address.show}
          options={[{ value: "", label: t`Every type` }, ...REASONS.map((r) => ({ value: r, label: reasons[r] }))]}
          onPick={(v) => onGo(address.at({ show: (v || "all") as FeedAddress["show"] }))}
        />
        {products.length > 1 && (
          <Pick
            label={t`Product`}
            value={address.product}
            options={[
              { value: "", label: t`Every product` },
              ...products.map((p) => ({ value: p.id, label: p.inbox.name })),
            ]}
            onPick={(v) => onGo(address.at({ product: v }))}
          />
        )}
      </span>
    </div>
  )
}
