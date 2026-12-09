import { useLingui } from "@lingui/react/macro"
import { ActivityIcon, BookOpenIcon, FileTextIcon, MapIcon, SparklesIcon, type LucideIcon } from "lucide-react"

import type { PublicKind } from "@/features/public/usePublicPages"

export const KIND_ICON: Record<PublicKind, LucideIcon> = {
  help: BookOpenIcon,
  updates: SparklesIcon,
  roadmap: MapIcon,
  status: ActivityIcon,
  docs: FileTextIcon,
}

export function useKindName(): Record<PublicKind, string> {
  const { t } = useLingui()
  return {
    help: t`Help center`,
    updates: t`Updates`,
    roadmap: t`Roadmap`,
    status: t`Status page`,
    docs: t`Docs site`,
  }
}

export const host = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "")
