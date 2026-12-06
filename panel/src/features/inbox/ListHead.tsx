import { Trans, useLingui } from "@lingui/react/macro"
import { EllipsisIcon, PlusIcon } from "lucide-react"
import { lazy, Suspense } from "react"
import { useNavigate } from "react-router"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import type { InboxAddress } from "@/features/inbox/address"
import { FilterMenu } from "@/features/inbox/filters/FilterMenu"
import { Search } from "@/features/inbox/Search"
import { useViewNames } from "@/features/inbox/viewNames"
import type { ViewActions } from "@/features/inbox/views/useViewActions"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { SHORTCUTS } from "@/lib/shortcuts"

const ActiveFilters = lazy(() =>
  import("@/features/inbox/filters/ActiveFilters").then((m) => ({ default: m.ActiveFilters }))
)
const ViewMenuItems = lazy(() => import("@/features/inbox/ViewMenuItems").then((m) => ({ default: m.ViewMenuItems })))

export function ListHead({
  address,
  views,
  onSelect,
  bulk,
}: {
  address: InboxAddress
  views: ViewActions
  onSelect?: () => void
  bulk?: React.ReactNode
}) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const names = useViewNames()
  const write = () => void navigate(address.href({ new: "1" }))
  useHotkeys({ [SHORTCUTS.newMail]: write })
  const title = address.saved
    ? (address.saved.view?.name ?? "")
    : address.assignee === "me"
      ? t`Assigned to you`
      : names[address.view]
  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="min-w-0 flex-1 truncate text-xl font-medium">{title}</h1>
        <MenuButton
          align="end"
          className="w-64"
          button={
            <Button variant="ghost" size="icon" aria-label={t`View options`} title={t`View options`}>
              <EllipsisIcon />
            </Button>
          }
        >
          <Suspense fallback={null}>
            <ViewMenuItems address={address} views={views} onSelect={onSelect} />
          </Suspense>
        </MenuButton>
        <Button onClick={write}>
          <PlusIcon data-icon="inline-start" />
          <Trans>New conversation</Trans>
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
