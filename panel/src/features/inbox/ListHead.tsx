import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, PenLineIcon } from "lucide-react"
import { Suspense } from "react"
import { useRouter } from "@hamur/adapter-react"

import { MenuButton } from "@/components/MenuButton"
import { ProductMark } from "@/components/ProductMark"
import { Button } from "@/components/ui/button"
import { STATUS_VIEWS, type InboxAddress } from "@/features/inbox/address"
import { FilterMenu } from "@/features/inbox/filters/FilterMenu"
import { Search } from "@/features/inbox/Search"
import { StatusTabs } from "@/features/inbox/StatusTabs"
import { useListName } from "@/features/inbox/viewNames"
import type { ViewActions } from "@/features/inbox/views/useViewActions"
import { useHome } from "@/features/overview/queries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { lazy } from "@/lib/lazy"
import { useProducts } from "@/lib/products"
import { SHORTCUTS } from "@/lib/shortcuts"

const ActiveFilters = lazy(() =>
  import("@/features/inbox/filters/ActiveFilters").then((m) => ({ default: m.ActiveFilters }))
)
const ViewMenuItems = lazy(() => import("@/features/inbox/ViewMenuItems").then((m) => ({ default: m.ViewMenuItems })))

function useViewLabel(address: InboxAddress) {
  const { t } = useLingui()
  const name = useListName(address)
  if (address.saved || !(STATUS_VIEWS as readonly string[]).includes(address.view)) return name
  if (address.assignee === "me") return t`Assigned to you`
  if (address.assignee === "unassigned") return t`Unassigned`
  return t`All conversations`
}

function ProductChips({ address }: { address: InboxAddress }) {
  const { t, i18n } = useLingui()
  const { navigate } = useRouter()
  const products = useProducts() ?? []
  const home = useHome().data
  if (products.length < 2) return null
  const number = new Intl.NumberFormat(i18n.locale)
  return (
    <div role="group" aria-label={t`Product`} className="y-chips y-mt8">
      {products.map((p) => {
        const on = address.product === p.id
        const waiting = home?.products.find((x) => x.inbox_id === p.id)?.waiting ?? 0
        return (
          <Button
            key={p.id}
            variant="outline"
            size="sm"
            aria-pressed={on}
            title={p.inbox.name}
            aria-label={p.inbox.name}
            onClick={() => void navigate(address.href({ product: on ? undefined : p.id }))}
          >
            <ProductMark inbox={p.inbox} size="xs" />
            <span className="y-s12">{number.format(waiting)}</span>
          </Button>
        )
      })}
    </div>
  )
}

export function ListHead({
  address,
  views,
  onSelect,
  text,
  action,
  search = true,
}: {
  address: InboxAddress
  views: ViewActions
  onSelect?: () => void
  text?: React.ReactNode
  action?: React.ReactNode
  search?: boolean
}) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const write = () => void navigate(address.href({ new: "1" }))
  useHotkeys({ [SHORTCUTS.newMail]: write })
  const label = useViewLabel(address)
  const tabs = (STATUS_VIEWS as readonly string[]).includes(address.view) && !address.saved
  return (
    <header className="flex shrink-0 flex-col">
      <div className="y-top">
        <div className="y-row relative">
          <h1 className="y-grow y-el">
            <Trans>Inbox</Trans>
          </h1>
          <MenuButton
            align="end"
            className="w-72"
            button={
              <Button variant="outline" size="sm" className="min-w-0" aria-label={t`View: ${label}`}>
                <span className="y-el max-w-36">{label}</span>
                <ChevronDownIcon aria-hidden className="y-i" size={14} />
              </Button>
            }
          >
            <Suspense fallback={null}>
              <ViewMenuItems address={address} views={views} onSelect={onSelect} />
            </Suspense>
          </MenuButton>
          {action ?? (
            <Button variant="outline" size="icon-sm" aria-label={t`New e-mail`} title={t`New e-mail`} onClick={write}>
              <PenLineIcon aria-hidden className="y-i" size={16} />
            </Button>
          )}
        </div>
        {text && <div className="y-s13 y-q y-mt8 flex flex-col gap-2">{text}</div>}
        {search && <Search address={address} filter={<FilterMenu address={address} />} />}
        {search && <ProductChips address={address} />}
        {(address.narrowed || address.scope) && (
          <div className="y-mt8">
            <Suspense fallback={null}>
              <ActiveFilters address={address} />
            </Suspense>
          </div>
        )}
      </div>
      {tabs && <StatusTabs address={address} />}
    </header>
  )
}
