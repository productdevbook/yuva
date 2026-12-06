import { useLingui } from "@lingui/react/macro"
import { Link } from "react-router"

import { MenuPopup } from "@/components/common/MenuPopup"
import type { OverflowTab } from "@/components/common/OverflowTabs"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"

export default function OverflowItems({ tabs }: { tabs: OverflowTab[] }) {
  const { i18n } = useLingui()
  const fmt = new Intl.NumberFormat(i18n.locale)
  return (
    <MenuPopup align="end" className="min-w-48">
      {tabs.map((tab) => (
        <DropdownMenuItem
          key={tab.key}
          render={tab.to !== undefined ? <Link to={tab.to} /> : undefined}
          onClick={tab.onSelect}
          title={tab.title}
          data-testid={tab.testId}
          className="justify-between"
        >
          <span className="truncate">{tab.label}</span>
          {tab.count !== undefined && (
            <span className="text-caption font-normal text-faint tabular-nums">
              {typeof tab.count === "number" ? fmt.format(tab.count) : tab.count}
            </span>
          )}
        </DropdownMenuItem>
      ))}
    </MenuPopup>
  )
}
