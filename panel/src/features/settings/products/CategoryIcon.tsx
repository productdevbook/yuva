import {
  BugIcon,
  CircleHelpIcon,
  FlameIcon,
  GaugeIcon,
  HeartIcon,
  LightbulbIcon,
  LockIcon,
  MessageCircleIcon,
  MessageSquareMoreIcon,
  PaletteIcon,
  RocketIcon,
  ShieldAlertIcon,
  SparklesIcon,
  StarIcon,
  TagIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
  WalletIcon,
  WrenchIcon,
  ZapIcon,
  type LucideIcon,
} from "lucide-react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"

const ICONS: Record<string, LucideIcon> = {
  bug: BugIcon,
  lightbulb: LightbulbIcon,
  heart: HeartIcon,
  "message-circle": MessageCircleIcon,
  "message-square-more": MessageSquareMoreIcon,
  star: StarIcon,
  sparkles: SparklesIcon,
  zap: ZapIcon,
  flame: FlameIcon,
  rocket: RocketIcon,
  wrench: WrenchIcon,
  gauge: GaugeIcon,
  palette: PaletteIcon,
  wallet: WalletIcon,
  lock: LockIcon,
  "shield-alert": ShieldAlertIcon,
  "circle-help": CircleHelpIcon,
  "thumbs-up": ThumbsUpIcon,
  "thumbs-down": ThumbsDownIcon,
  tag: TagIcon,
}

export function CategoryIconPicker({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string
  value: string
  disabled?: boolean
  onChange: (icon: string) => void
}) {
  const Icon = ICONS[value] ?? TagIcon
  return (
    <MenuButton
      align="start"
      button={
        <Button type="button" variant="outline" size="icon" aria-label={label} disabled={disabled}>
          <Icon />
        </Button>
      }
    >
      <div className="grid grid-cols-5">
        {Object.entries(ICONS).map(([name, Item]) => (
          <DropdownMenuItem key={name} aria-label={name} className="justify-center p-2" onClick={() => onChange(name)}>
            <Item />
          </DropdownMenuItem>
        ))}
      </div>
    </MenuButton>
  )
}
