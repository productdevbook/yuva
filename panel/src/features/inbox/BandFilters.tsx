import { useLingui } from "@lingui/react/macro"
import { ChevronDownIcon } from "lucide-react"
import { useRouter } from "@hamur/adapter-react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu"
import type { InboxAddress } from "@/features/inbox/address"
import { useChoices } from "@/features/inbox/filters/useChoices"
import { useProducts } from "@/lib/products"
import { cn } from "@/lib/utils"

const BAND = ["channel_kind", "label_id", "assignee", "sla_state"]
const ORDER_OF = { waiting: "oldest", sla_due: "due", priority: "priority", last_activity: "recent" }

export function BandMenu({
  name,
  value,
  options,
  all,
  onPick,
  strong,
}: {
  name: string
  value: string
  options: [string, string][]
  all?: string
  onPick: (value: string) => void
  strong?: boolean
}) {
  const picked = options.find(([v]) => v === value)?.[1]
  return (
    <MenuButton
      align="end"
      className="max-h-80 min-w-56 overflow-y-auto"
      button={
        <Button
          variant={picked || strong ? "outline" : "ghost"}
          size="sm"
          className={cn("max-w-48 font-normal", picked || strong ? "font-medium" : "text-muted-foreground")}
          aria-label={picked ? `${name}: ${picked}` : name}
        >
          <span className="truncate">{picked ?? name}</span>
          <ChevronDownIcon data-icon="inline-end" className="text-muted-foreground" />
        </Button>
      }
    >
      <DropdownMenuRadioGroup value={value} onValueChange={(v: string) => onPick(v)}>
        {all !== undefined && (
          <DropdownMenuRadioItem closeOnClick value="">
            {all}
          </DropdownMenuRadioItem>
        )}
        {options.map(([v, label]) => (
          <DropdownMenuRadioItem closeOnClick key={v} value={v}>
            <span className="truncate">{label}</span>
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </MenuButton>
  )
}

export function BandFilters({ address }: { address: InboxAddress }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const products = useProducts() ?? []
  const choices = useChoices(address)
  const go = (key: string) => (v: string) => void navigate(address.href({ [key]: v || undefined }))
  const order = choices.find((c) => c.key === "order")
  const sorted = address.order || ORDER_OF[address.filters.sort ?? "last_activity"]
  return (
    <div role="group" aria-label={t`Filters`} className="flex items-center gap-0.5">
      {products.length > 1 && (
        <BandMenu
          name={t`Product`}
          value={address.product}
          all={t`All products`}
          options={products.map((p) => [p.id, p.inbox.name])}
          onPick={go("product")}
        />
      )}
      {BAND.map((key) => {
        const c = choices.find((x) => x.key === key)
        return c ? (
          <BandMenu
            key={key}
            name={c.label}
            value={address.params.get(key) ?? ""}
            all={t`All`}
            options={c.options}
            onPick={go(key)}
          />
        ) : null
      })}
      {order && <BandMenu name={t`Ordering`} value={sorted} options={order.options} onPick={go("order")} strong />}
    </div>
  )
}
