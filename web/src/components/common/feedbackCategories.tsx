import { useLingui } from "@lingui/react/macro"
import type { Tone } from "@/components/common/ToneChip"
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
import { useCallback, useMemo } from "react"

import type { Inbox, InboxFeedbackCategory } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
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

const TONES: Record<string, { icon: string; tone: Tone; tag: string }> = {
  bug: { icon: "text-bad", tone: "bad", tag: "bg-bad-wash text-bad" },
  idea: { icon: "text-warn", tone: "info", tag: "bg-warn-wash text-warn" },
  praise: { icon: "text-brand", tone: "ok", tag: "bg-ok-wash text-ok" },
}
const NEUTRAL = { icon: "text-faint", tone: "quiet" as Tone, tag: "bg-raise text-fg2" }

export function categoryTone(key: string) {
  return TONES[key] ?? NEUTRAL
}

export function CategoryIcon({ name, className }: { name: string; className?: string }) {
  const Icon = CATEGORY_ICONS[name] ?? TagIcon
  return <Icon className={cn("size-3.5", className)} />
}

function categoryName(names: Record<string, string>, locales: string[]) {
  for (const l of locales) {
    const hit = names[l] ?? names[l.split("-")[0]!]
    if (hit) return hit
  }
  return names.en ?? Object.values(names)[0]
}

type CategoryOption = { key: string; name: string; icon: string }

function option(c: InboxFeedbackCategory, inbox: Inbox, locale: string): CategoryOption {
  return { key: c.key, icon: c.icon, name: categoryName(c.names, [locale, inbox.default_locale]) ?? c.key }
}

export function useFeedbackCategories(inboxId?: string) {
  const { i18n } = useLingui()
  const inboxes = useInboxes().data
  const locale = i18n.locale
  const list = useMemo(() => {
    const seen = new Map<string, CategoryOption>()
    for (const inbox of inboxes ?? []) {
      if (inboxId && inbox.id !== inboxId) continue
      for (const c of inbox.feedback_categories) if (!seen.has(c.key)) seen.set(c.key, option(c, inbox, locale))
    }
    return [...seen.values()]
  }, [inboxes, inboxId, locale])
  const find = useCallback(
    (key: string, owner?: string): CategoryOption => {
      const inbox = owner ? inboxes?.find((i) => i.id === owner) : undefined
      const own = inbox?.feedback_categories.find((c) => c.key === key)
      if (inbox && own) return option(own, inbox, locale)
      return list.find((c) => c.key === key) ?? { key, name: key, icon: "tag" }
    },
    [inboxes, list, locale]
  )
  return { list, find }
}
