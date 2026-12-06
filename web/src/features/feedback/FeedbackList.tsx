import { categoryTone, useFeedbackCategories } from "@/components/common/feedbackCategories"
import { useEnumText } from "@/components/common/text"
import { ToneChip, type Tone } from "@/components/common/ToneChip"
import type { FeedbackCategory, FeedbackProgress } from "@/lib/api"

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
