import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, LayoutGridIcon, PlusIcon, SearchIcon, SettingsIcon } from "lucide-react"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ProductMark } from "@/components/ProductMark"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { byAttention, productRows } from "@/features/overview/data"
import { HealthNote } from "@/features/overview/HealthNote"
import { useHome } from "@/features/overview/queries"
import { foldText } from "@/lib/highlight"
import type { Product } from "@/lib/products"
import { useSession } from "@/lib/session"
import { useMinute } from "@/lib/sla"

const SEARCH_FROM = 7

export function ProductItems({
  products,
  current,
  onPick,
}: {
  products: Product[]
  current: string
  onPick: (id: string) => void
}) {
  const { t, i18n } = useLingui()
  const { navigate } = useRouter()
  const { canManage } = useSession()
  const now = useMinute()
  const home = useHome().data
  const [text, setText] = useState("")
  const rows = home ? byAttention(productRows(home, products), now) : []
  const word = foldText(text.trim())
  const shown = (rows.length ? rows.map((r) => r.inbox) : products.map((p) => p.inbox)).filter(
    (inbox) => !word || foldText(inbox.name).includes(word)
  )
  const row = (id: string) => rows.find((r) => r.inbox.id === id)
  const number = new Intl.NumberFormat(i18n.locale)
  const chosen = products.find((p) => p.id === current)
  return (
    <>
      {products.length >= SEARCH_FROM && (
        <div className="flex items-center gap-2 border-b px-2 pb-1.5">
          <SearchIcon aria-hidden className="size-4 text-muted-foreground" />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            placeholder={t`Search products`}
            aria-label={t`Search products`}
            className="h-8 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
      )}
      <DropdownMenuGroup>
        <DropdownMenuItem onClick={() => onPick("")}>
          <LayoutGridIcon />
          <Trans>All products</Trans>
          {home && home.inbox.waiting > 0 && (
            <span className="ms-auto text-xs text-muted-foreground tabular-nums">
              <Trans>{home.inbox.waiting} waiting</Trans>
            </span>
          )}
          {!current && <CheckIcon className="text-primary" />}
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        {rows.length > 0 && (
          <DropdownMenuLabel>
            <Trans>Needing attention first</Trans>
          </DropdownMenuLabel>
        )}
        {shown.map((inbox) => {
          const r = row(inbox.id)
          return (
            <DropdownMenuItem
              key={inbox.id}
              className="gap-2.5 py-1.5"
              aria-current={inbox.id === current ? "true" : undefined}
              onClick={() => onPick(inbox.id)}
            >
              <ProductMark inbox={inbox} size="sm" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{inbox.name}</span>
                {r && <HealthNote row={r} />}
              </span>
              {r && r.home.waiting > 0 ? (
                <span className="text-xs font-medium text-late tabular-nums">{number.format(r.home.waiting)}</span>
              ) : (
                r && <span className="text-xs text-muted-foreground">—</span>
              )}
              {inbox.id === current && <CheckIcon className="text-primary" />}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuGroup>
      {canManage && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            {chosen && (
              <DropdownMenuItem onClick={() => void navigate(`/settings/inboxes/${chosen.id}`)}>
                <SettingsIcon />
                <Trans>{chosen.inbox.name} settings</Trans>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => void navigate("/setup/new")}>
              <PlusIcon />
              <Trans>Add product</Trans>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </>
      )}
    </>
  )
}
