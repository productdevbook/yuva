import { useLingui } from "@lingui/react/macro"
import { ThumbsDownIcon, ThumbsUpIcon } from "lucide-react"

import type { Conversation, Rating } from "@/lib/api"
import { cn } from "@/lib/utils"

export function currentRating(c: Pick<Conversation, "rating" | "closed_at" | "status">) {
  if (c.status !== "closed" || !c.rating) return undefined
  if (c.closed_at && c.rating.rated_at < c.closed_at) return undefined
  return c.rating
}

export function RatingMark({ rating, comment }: { rating: Rating; comment?: string }) {
  const { t } = useLingui()
  const label = rating === "good" ? t`Rated good` : t`Rated bad`
  const Icon = rating === "good" ? ThumbsUpIcon : ThumbsDownIcon
  return (
    <span
      role="img"
      aria-label={label}
      title={comment ? `${label} · “${comment}”` : label}
      data-testid="rating"
      data-rating={rating}
    >
      <Icon
        aria-hidden
        className={cn("inline size-4 align-text-bottom", rating === "good" ? "text-success" : "text-destructive")}
      />
    </span>
  )
}
