import { useLingui } from "@lingui/react/macro"

import { withoutCardLines } from "@/features/conversation/messages/ArticleCards"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { Extras } from "@/features/conversation/messages/Extras"
import { Highlight } from "@/features/conversation/messages/Highlight"
import { MessageMenu } from "@/features/conversation/messages/MessageMenu"
import { hitClass, teamClass, textClass, Time, useWho, Who } from "@/features/conversation/messages/parts"
import type { Message } from "@/lib/api"
import { cn } from "@/lib/utils"

export function ChatMessage({
  m,
  ctx,
  name,
  first,
  last,
  latest,
}: {
  m: Message
  ctx: ThreadContext
  name: string
  first: boolean
  last: boolean
  latest: boolean
}) {
  const { t } = useLingui()
  const who = useWho(m, ctx, name)
  const team = m.direction === "out"
  const text = withoutCardLines(m.body, m.cards)
  const read = !!ctx.contactReadAt && Date.parse(m.created_at) <= Date.parse(ctx.contactReadAt)
  return (
    <article
      tabIndex={-1}
      className={cn(
        "group/message relative min-w-0 outline-none",
        team
          ? cn(teamClass, first ? "mt-3 rounded-t-lg pt-2.5" : "pt-1", last && "mb-1 rounded-b-lg pb-2.5")
          : first
            ? "pt-4"
            : "pt-1"
      )}
      aria-label={first ? undefined : who}
      data-testid="message"
      data-message-id={m.id}
    >
      {first && (
        <header className="flex min-w-0 items-baseline gap-2 pe-16">
          <Who>{who}</Who>
          <Time iso={m.created_at} />
        </header>
      )}
      <MessageMenu
        m={m}
        ctx={ctx}
        className={cn(
          "absolute",
          team ? "end-3 bg-raise" : "end-0 bg-background",
          first ? (team ? "top-2" : "top-3.5") : "top-1"
        )}
      />
      {text && (
        <p className={cn("m-0 pointer-coarse:pe-8", textClass, ctx.find?.current === m.id && hitClass)} dir="auto">
          <Highlight text={text} query={ctx.find?.query} />
        </p>
      )}
      <Extras m={m} latest={latest} />
      {latest && team && !m.delivery && (
        <p className="m-0 mt-0.5 text-caption text-muted-foreground" data-testid={read ? "ticks-read" : "ticks-sent"}>
          {read ? t`Read` : t`Sent`}
        </p>
      )}
    </article>
  )
}
