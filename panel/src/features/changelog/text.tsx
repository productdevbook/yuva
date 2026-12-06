import { useLingui } from "@lingui/react/macro"
import { CalendarClockIcon, CircleCheckIcon, PencilLineIcon, TriangleAlertIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import type { ChangelogEntrySummary, ChangelogLabel, ChangelogScheduleFailure } from "@/lib/api"

export const LABELS: ChangelogLabel[] = ["new", "improved", "fixed"]

export function useLabelText(): Record<ChangelogLabel, string> {
  const { t } = useLingui()
  return { new: t`New`, improved: t`Improved`, fixed: t`Fixed` }
}

export function useFailureText(): Record<ChangelogScheduleFailure["reason"], string> {
  const { t } = useLingui()
  return {
    lost_right: t`The member who scheduled it may no longer publish.`,
    key_revoked: t`The API key that scheduled it was revoked.`,
    key_scope_lost: t`The API key that scheduled it can no longer publish.`,
    no_default_translation: t`It had no text in the main language.`,
  }
}

export function entryTitle(translations: { locale: string; title: string }[], ...prefer: string[]): string {
  for (const l of prefer) {
    const tr = translations.find((x) => x.locale === l)
    if (tr?.title) return tr.title
  }
  return translations[0]?.title ?? ""
}

export function EntryState({ entry }: { entry: Pick<ChangelogEntrySummary, "state" | "schedule_failed"> }) {
  const { t } = useLingui()
  const names = { draft: t`Draft`, scheduled: t`Scheduled`, published: t`Published` }
  return (
    <Badge variant="outline">
      {entry.schedule_failed ? (
        <TriangleAlertIcon className="text-late" />
      ) : entry.state === "published" ? (
        <CircleCheckIcon className="text-good" />
      ) : entry.state === "scheduled" ? (
        <CalendarClockIcon />
      ) : (
        <PencilLineIcon />
      )}
      {entry.schedule_failed ? t`Schedule failed` : names[entry.state]}
    </Badge>
  )
}
