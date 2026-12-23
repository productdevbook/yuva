import { useLingui } from "@lingui/react/macro"
import { Suspense } from "react"

import { Checkbox } from "@/components/ui/checkbox"
import { STATUS_VIEWS, type InboxAddress } from "@/features/inbox/address"
import { StatusTabs } from "@/features/inbox/StatusTabs"
import type { Selection } from "@/hooks/use-selection"
import { lazy } from "@/lib/lazy"

const BandFilters = lazy(() => import("@/features/inbox/BandFilters").then((m) => ({ default: m.BandFilters })))

export function ListBand({ address, sel, count }: { address: InboxAddress; sel: Selection; count: number }) {
  const { t } = useLingui()
  const tabs = (STATUS_VIEWS as readonly string[]).includes(address.view) && !address.saved
  return (
    <div className="flex min-h-11 items-center gap-4 border-b bg-band ps-4 pe-2 text-sm max-md:hidden">
      {count > 0 && (
        <Checkbox
          checked={false}
          onCheckedChange={() => {
            sel.start()
            sel.toggleAll()
          }}
          aria-label={t`Select all`}
        />
      )}
      {tabs && <StatusTabs address={address} />}
      <div className="ms-auto max-lg:hidden @max-3xl:hidden">
        <Suspense fallback={null}>
          <BandFilters address={address} />
        </Suspense>
      </div>
    </div>
  )
}
