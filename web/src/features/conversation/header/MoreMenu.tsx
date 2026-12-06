import { useLingui } from "@lingui/react/macro"
import { EllipsisIcon } from "lucide-react"
import { lazy } from "react"

import { MenuButton } from "@/components/common/MenuButton"
import { SHORTCUTS } from "@/components/common/shortcuts"
import type { Commands } from "@/features/conversation/commands"
import type { MoreView } from "@/features/conversation/header/menus"

const load = () => import("@/features/conversation/header/MoreItems")
const MoreItems = lazy(() => load().then((m) => ({ default: m.MoreItems })))

export function MoreMenu({
  view,
  onView,
  run,
}: {
  view: MoreView | null
  onView: (v: MoreView | null) => void
  run: Commands
}) {
  const { t } = useLingui()
  return (
    <MenuButton
      open={view !== null}
      onOpenChange={(open) => onView(open ? "more" : null)}
      load={load}
      menu={<MoreItems view={view ?? "more"} onView={onView} run={run} />}
      variant="plain"
      size="icon-bar-tall"
      aria-label={t`More actions`}
      title={`${t`More actions`} (${SHORTCUTS.more})`}
      data-testid="conversation-menu"
    >
      <EllipsisIcon />
    </MenuButton>
  )
}
