import { categoryTone, CategoryIcon, useFeedbackCategories } from "@/components/common/feedbackCategories"
import { FeedbackDetails, ScoreMark } from "@/features/conversation/Feedback"
import { Attachments } from "@/features/conversation/messages/Attachments"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { Highlight } from "@/features/conversation/messages/Highlight"
import { MessageMenu } from "@/features/conversation/messages/MessageMenu"
import { hitClass, textClass, Time, Who } from "@/features/conversation/messages/parts"
import type { Feedback, Message } from "@/lib/api"
import { cn } from "@/lib/utils"

export function FeedbackMessage({
  m,
  ctx,
  name,
  feedback,
}: {
  m: Message
  ctx: ThreadContext
  name: string
  feedback: Feedback
}) {
  const category = useFeedbackCategories().find(feedback.category, ctx.inboxId)
  return (
    <article
      tabIndex={-1}
      className="group/message min-w-0 pt-4 outline-none"
      data-testid="feedback-card"
      data-message-id={m.id}
    >
      <header className="flex min-w-0 items-center gap-2">
        <Who>{name}</Who>
        <span className="inline-flex shrink-0 items-center gap-1 text-caption text-muted-foreground">
          <CategoryIcon name={category.icon} className={categoryTone(feedback.category).icon} />
          {category.name}
        </span>
        <ScoreMark score={feedback.score} />
        <Time iso={m.created_at} />
        <span className="flex-1" />
        <MessageMenu m={m} ctx={ctx} />
      </header>
      {m.body && (
        <p className={cn("m-0", textClass, ctx.find?.current === m.id && hitClass)} dir="auto">
          <Highlight text={m.body} query={ctx.find?.query} />
        </p>
      )}
      <div className="mt-3 empty:hidden">
        <Attachments items={m.attachments} />
      </div>
      <FeedbackDetails feedback={feedback} inboxId={ctx.inboxId} />
    </article>
  )
}
