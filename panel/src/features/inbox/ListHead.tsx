import { useLingui } from "@lingui/react/macro"
import { SquarePenIcon } from "lucide-react"
import { lazy, Suspense } from "react"
import { useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import type { InboxAddress } from "@/features/inbox/address"
import { FilterMenu } from "@/features/inbox/filters/FilterMenu"
import { Search } from "@/features/inbox/Search"
import { ViewMenu } from "@/features/inbox/ViewMenu"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { SHORTCUTS } from "@/lib/shortcuts"

const ActiveFilters = lazy(() =>
  import("@/features/inbox/filters/ActiveFilters").then((m) => ({ default: m.ActiveFilters }))
)

export function ListHead({
  address,
  onSelect,
  bulk,
}: {
  address: InboxAddress
  onSelect?: () => void
  bulk?: React.ReactNode
}) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const write = () => void navigate(address.href({ new: "1" }))
  useHotkeys({ [SHORTCUTS.newMail]: write })
  return (
    <header className="flex shrink-0 flex-col gap-3 p-4 pb-3">
      <div className="flex items-center gap-1">
        <ViewMenu address={address} onSelect={onSelect} />
        <Button variant="ghost" size="icon-sm" onClick={write} aria-label={t`New message`} title={t`New message`}>
          <SquarePenIcon />
        </Button>
      </div>
      {bulk || <Search address={address} filter={<FilterMenu address={address} />} />}
      {(address.narrowed || address.scope) && (
        <Suspense fallback={null}>
          <ActiveFilters address={address} />
        </Suspense>
      )}
    </header>
  )
}
