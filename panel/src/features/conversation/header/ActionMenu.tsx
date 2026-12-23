import { useLingui } from "@lingui/react/macro"
import { EllipsisIcon } from "lucide-react"
import { useState } from "react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { lazy } from "@/lib/lazy"
import type { PageAction } from "@/lib/pageActions"
import { SHORTCUTS } from "@/lib/shortcuts"

const ActionItems = lazy(() =>
  import("@/features/conversation/header/ActionItems").then((m) => ({ default: m.ActionItems }))
)

export function ActionMenu({ groups, keys, outline }: { groups: PageAction[][]; keys: boolean; outline?: boolean }) {
  const { t } = useLingui()
  const [open, setOpen] = useState(false)
  useHotkeys({ [SHORTCUTS.more]: () => setOpen(true) }, keys)
  return (
    <MenuButton
      open={open}
      onOpenChange={setOpen}
      align="end"
      className="w-72"
      button={
        <Button
          variant={outline ? "outline" : "ghost"}
          size={outline ? "icon" : "icon-sm"}
          aria-label={t`More actions`}
          title={`${t`More actions`} (${SHORTCUTS.more})`}
        >
          <EllipsisIcon aria-hidden className="y-i" size={16} />
        </Button>
      }
    >
      <ActionItems groups={groups} />
    </MenuButton>
  )
}
