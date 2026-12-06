import { Trans } from "@lingui/react/macro"
import { BookTextIcon, KeyboardIcon, MessageCircleIcon, SparklesIcon } from "lucide-react"

import { useShell } from "@/app/shell"
import { MenuPopup } from "@/components/common/MenuPopup"
import { RELEASES_URL } from "@/components/shell/workspaceMark"
import { DropdownMenuItem, DropdownMenuShortcut } from "@/components/ui/dropdown-menu"

const DOCS_URL = "https://useyuva.com/docs"
const FEEDBACK_URL = "https://github.com/productdevbook/yuva/issues/new"

export default function HelpItems({ onNavigate }: { onNavigate?: () => void }) {
  const { openShortcuts } = useShell()
  return (
    <MenuPopup align="start" side="top" className="w-56">
      <DropdownMenuItem
        onClick={() => {
          onNavigate?.()
          openShortcuts()
        }}
        data-testid="menu-shortcuts"
      >
        <KeyboardIcon />
        <Trans>Keyboard shortcuts</Trans>
        <DropdownMenuShortcut>?</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem render={<a href={DOCS_URL} target="_blank" rel="noreferrer" />} data-testid="menu-docs">
        <BookTextIcon />
        <Trans>Docs</Trans>
      </DropdownMenuItem>
      <DropdownMenuItem
        render={<a href={RELEASES_URL} target="_blank" rel="noreferrer" />}
        data-testid="menu-whats-new"
      >
        <SparklesIcon />
        <Trans>What's new</Trans>
      </DropdownMenuItem>
      <DropdownMenuItem
        render={<a href={FEEDBACK_URL} target="_blank" rel="noreferrer" />}
        data-testid="menu-send-feedback"
      >
        <MessageCircleIcon />
        <Trans>Send feedback</Trans>
      </DropdownMenuItem>
    </MenuPopup>
  )
}
