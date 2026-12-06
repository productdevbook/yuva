import { useLingui } from "@lingui/react/macro"
import { ListFilterIcon } from "lucide-react"
import { lazy, Suspense, useState } from "react"
import { useNavigate } from "react-router"

import { PopupButton } from "@/components/common/PopupButton"
import type { InboxAddress } from "@/features/inbox/address"

const load = () => import("@/features/inbox/FilterForm")
const FilterForm = lazy(() => load().then((m) => ({ default: m.FilterForm })))
const ActiveFilters = lazy(() => load().then((m) => ({ default: m.ActiveFilters })))

export function InboxFilter({ address }: { address: InboxAddress }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  return (
    <PopupButton
      open={open}
      onOpenChange={setOpen}
      popup={
        <FilterForm
          address={address}
          onChange={(key, value) => navigate(address.href({ [key]: value || undefined }))}
        />
      }
      popupClassName="w-80 p-2"
      variant="plain"
      size="icon-bar"
      className={address.narrowed ? "text-foreground" : "text-faint"}
      aria-label={t`Filter`}
      title={t`Filter`}
      data-testid="filter-button"
    >
      <ListFilterIcon aria-hidden />
    </PopupButton>
  )
}

export function InboxFilterChips({ address }: { address: InboxAddress }) {
  return address.narrowed ? (
    <Suspense fallback={null}>
      <ActiveFilters address={address} />
    </Suspense>
  ) : null
}
