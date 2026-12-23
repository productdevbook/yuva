import { useLingui } from "@lingui/react/macro"
import { ListFilterIcon } from "lucide-react"
import { Suspense, useState } from "react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import type { InboxAddress } from "@/features/inbox/address"
import type { Choice } from "@/features/inbox/filters/useChoices"
import { lazy } from "@/lib/lazy"

const FilterItems = lazy(() => import("@/features/inbox/filters/FilterItems").then((m) => ({ default: m.FilterItems })))

const FilterDialog = lazy(() =>
  import("@/features/inbox/filters/FilterDialog").then((m) => ({ default: m.FilterDialog }))
)

export function FilterMenu({ address, button }: { address: InboxAddress; button?: React.ReactElement }) {
  const { t } = useLingui()
  const [typed, setTyped] = useState<Choice | null>(null)
  return (
    <>
      <MenuButton
        align="end"
        className="w-52"
        button={
          button ?? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t`Filter`}
              aria-pressed={address.narrowed}
              className="-me-2"
            >
              <ListFilterIcon aria-hidden className="y-i" size={16} />
            </Button>
          )
        }
      >
        <FilterItems address={address} onType={setTyped} />
      </MenuButton>
      {typed && (
        <Suspense fallback={null}>
          <FilterDialog c={typed} address={address} onClose={() => setTyped(null)} />
        </Suspense>
      )}
    </>
  )
}
