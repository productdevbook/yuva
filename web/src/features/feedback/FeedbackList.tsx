import { useLingui } from "@lingui/react/macro"

import { hostPath } from "@/components/common"
import { categoryTone, useFeedbackCategories } from "@/components/common/feedbackCategories"
import { useEnumText } from "@/components/common/text"
import { ToneChip, type Tone } from "@/components/common/ToneChip"
import { useCounts } from "@/features/inbox/queries"
import type { Feedback, FeedbackCategory, FeedbackProgress } from "@/lib/api"

type Category = FeedbackCategory | "all"

const progressTone: Record<FeedbackProgress, Tone> = {
  planned: "info",
  in_progress: "warn",
  done: "ok",
  wont_do: "quiet",
}

export function CategoryPill({
  category,
  inboxId,
  className,
}: {
  category: FeedbackCategory
  inboxId?: string
  className?: string
}) {
  const { find } = useFeedbackCategories()
  return (
    <ToneChip tone={categoryTone(category).tone} className={className} testId="category-chip" data-category={category}>
      {find(category, inboxId).name}
    </ToneChip>
  )
}

export function ProgressPill({ progress }: { progress: FeedbackProgress }) {
  const text = useEnumText()
  return (
    <ToneChip tone={progressTone[progress]} testId="progress-chip" data-progress={progress}>
      {text.progress[progress]}
    </ToneChip>
  )
}

export function feedbackPlace(f?: Feedback) {
  if (!f) return ""
  if (f.page_url) return [f.page_title || hostPath(f.page_url)].filter(Boolean).join(" · ")
  const app = [f.app_version && `${f.app_version}`, [f.os, f.os_version].filter(Boolean).join(" "), f.device_model]
  return app.filter(Boolean).join(" · ")
}

export type FeedbackCategoryFilter = Category

export function useFeedbackTypes(inboxId: string, category: Category) {
  const { t } = useLingui()
  const counts = useCounts().data
  const known = useFeedbackCategories(inboxId || undefined).list
  const open = (k: Category) =>
    k === "all" ? (counts?.feedback ?? 0) : (counts?.feedback_categories.find((x) => x.category === k)?.count ?? 0)
  const keys = [
    ...known.map((c) => c.key),
    ...(counts?.feedback_categories ?? []).map((x) => x.category).filter((k) => !known.some((c) => c.key === k)),
  ]
  const types: { key: Category; name: string; icon?: string }[] = [
    { key: "all", name: t`All` },
    ...keys
      .filter((k) => k !== "other" || category === "other" || open("other") > 0)
      .map((k) => known.find((c) => c.key === k) ?? { key: k, name: k, icon: "tag" }),
  ]
  return { types, open }
}
