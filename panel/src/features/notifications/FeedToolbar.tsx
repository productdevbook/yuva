import { Trans, useLingui } from "@lingui/react/macro"
import { CheckCheckIcon, ChevronDownIcon } from "lucide-react"
import { Link } from "react-router"

import { MenuButton } from "@/components/MenuButton"
import { SelectionBar } from "@/components/SelectionBar"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { REASONS, useReasonNames } from "@/features/notifications/feedText"
import type { Selection } from "@/hooks/use-selection"
import type { Product } from "@/lib/products"
import { cn } from "@/lib/utils"

export type FeedAddress = {
  show: string
  unread: boolean
  product: string
  at: (patch: Partial<Omit<FeedAddress, "at">>) => string
}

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

export function FeedToolbar({
  address,
  left,
  selection,
  grouped,
  onGrouped,
  products,
  onMarkSelected,
  onGo,
}: {
  address: FeedAddress
  left: number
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
          <Button variant="outline" size="sm" onClick={onMarkSelected}>
            <CheckCheckIcon data-icon="inline-start" />
            <Trans>Mark as read</Trans>
          </Button>
        </SelectionBar>
      </div>
    )
  return (
    <div className="flex min-h-12 flex-wrap items-center gap-x-2 gap-y-1 border-b bg-band px-4 py-1">
      {all}
      <Segment to={address.at({ unread: false })} on={!address.unread}>
        <Trans>All</Trans>
      </Segment>
      <Segment to={address.at({ unread: true })} on={address.unread}>
        <Trans>Unread</Trans>
        {left > 0 && (
          <span className="rounded-full bg-foreground/5 px-1.5 text-xs leading-5 font-medium tabular-nums">{left}</span>
        )}
      </Segment>
      <span className="flex-1" />
      <Label className="flex h-8 items-center gap-2 text-sm font-normal max-md:h-10">
        <Switch checked={grouped} onCheckedChange={onGrouped} />
        <Trans>Group by conversation</Trans>
      </Label>
      <span className="flex items-center max-md:hidden">
        <Pick
          label={t`Type`}
          value={address.show === "all" ? "" : address.show}
          options={[{ value: "", label: t`Every type` }, ...REASONS.map((r) => ({ value: r, label: reasons[r] }))]}
          onPick={(v) => onGo(address.at({ show: v || "all" }))}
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
