import { useLingui } from "@lingui/react/macro"
import { ChevronDownIcon } from "lucide-react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import type { InboxAddress } from "@/features/inbox/address"
import { useCounts } from "@/features/inbox/queries"
import { useViewNames } from "@/features/inbox/viewNames"
import { useViewActions } from "@/features/inbox/views/useViewActions"
import { lazy } from "@/lib/lazy"

const ViewMenuItems = lazy(() => import("@/features/inbox/ViewMenuItems").then((m) => ({ default: m.ViewMenuItems })))

export function ViewMenu({ address, onSelect }: { address: InboxAddress; onSelect?: () => void }) {
  const { i18n } = useLingui()
  const names = useViewNames()
  const views = useViewActions(address)
  const { view, saved, q, narrowed, product } = address
  const total = useCounts(undefined, null, product).data?.all
  const counted = view === "todo" && !saved && !q && !narrowed && !!total
  return (
    <>
      <h1 className="min-w-0 flex-1">
        <MenuButton
          className="w-64"
          button={
            <Button variant="ghost" className="max-w-full gap-2 px-1.5 text-lg font-medium">
              <span className="truncate">{saved ? saved.view?.name : names[view]}</span>
              {counted && (
                <span className="font-normal text-muted-foreground tabular-nums">
                  {new Intl.NumberFormat(i18n.locale).format(total)}
                </span>
              )}
              <ChevronDownIcon data-icon="inline-end" className="text-muted-foreground" />
            </Button>
          }
        >
          <ViewMenuItems address={address} views={views} onSelect={onSelect} />
        </MenuButton>
      </h1>
      {views.dialogs}
    </>
  )
}
