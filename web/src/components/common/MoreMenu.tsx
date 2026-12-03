import { useLingui } from "@lingui/react/macro"
import { MoreHorizontalIcon } from "lucide-react"
import { Fragment } from "react"

import { keyLabel } from "@/components/common/ShortcutSheet"
import { ShortcutTip } from "@/components/shell/PageHeader"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

type MoreAction = {
  key: string
  label: React.ReactNode
  icon?: React.ReactNode
  shortcut?: string
  href?: string
  onClick?: () => void
  disabled?: boolean
  bad?: boolean
  separated?: boolean
  testId?: string
}

export function MoreMenu({
  actions,
  label,
  testId = "header-more",
}: {
  actions: (MoreAction | false | null | undefined)[]
  label?: string
  testId?: string
}) {
  const { t } = useLingui()
  const items = actions.filter((a): a is MoreAction => !!a)
  if (items.length === 0) return null
  const name = label ?? t`More actions`
  return (
    <DropdownMenu>
      <ShortcutTip label={name}>
        <DropdownMenuTrigger render={<Button variant="plain" size="icon-bar" />} aria-label={name} data-testid={testId}>
          <MoreHorizontalIcon aria-hidden />
        </DropdownMenuTrigger>
      </ShortcutTip>
      <DropdownMenuContent align="end" className="min-w-52">
        {items.map((a, i) => (
          <Fragment key={a.key}>
            {a.separated && i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem
              render={a.href ? <a href={a.href} target="_blank" rel="noreferrer noopener" /> : undefined}
              onClick={a.onClick}
              disabled={a.disabled}
              className={cn(a.bad && "text-bad")}
              data-testid={a.testId}
            >
              {a.icon}
              <span className="flex-1">{a.label}</span>
              {a.shortcut && <DropdownMenuShortcut>{keyLabel(a.shortcut).join("")}</DropdownMenuShortcut>}
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
