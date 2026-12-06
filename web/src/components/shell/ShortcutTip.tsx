import { Kbd } from "@/components/common/Kbd"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

export function ShortcutTip({
  label,
  shortcut,
  children,
}: {
  label: string
  shortcut?: string
  children: React.ReactElement
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent>
        {label}
        {shortcut && <Kbd look="on-ink">{shortcut}</Kbd>}
      </TooltipContent>
    </Tooltip>
  )
}
