import { Plural, Trans } from "@lingui/react/macro"

import { TypingDots } from "@/components/common/TypingDots"
import type { PendingReply } from "@/features/conversation/actions"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { EventLine } from "@/features/conversation/messages/EventLine"
import { teamClass, textClass } from "@/features/conversation/messages/parts"
import { RatingMark } from "@/features/conversation/rating"
import type { Message } from "@/lib/api"
import { cn } from "@/lib/utils"

export function Rated({ m, ctx, name }: { m: Message; ctx: ThreadContext; name: string }) {
  const first = name.split(" ")[0]
  const rating = m.event?.rating
  if (!rating) return <EventLine m={m} ctx={ctx} />
  return (
    <p className="m-0 py-3 text-body" data-testid="rated">
      <Trans>
        {first} rated the conversation <RatingMark rating={rating} />
      </Trans>
      {m.body && <span className="text-muted-foreground"> · “{m.body}”</span>}
    </p>
  )
}

export function Sending({ p }: { p: PendingReply }) {
  return (
    <div className={cn(teamClass, "my-3 rounded-lg py-2.5 opacity-70")} data-testid="pending-reply">
      {p.body.trim() && (
        <p className={cn("m-0", textClass)} dir="auto">
          {p.body}
        </p>
      )}
      <p className="m-0 text-caption text-muted-foreground">
        {p.files.length > 0 && `${p.files.map((f) => f.name).join(", ")} · `}
        {p.sendAt ? (
          <Trans>Scheduling…</Trans>
        ) : p.close ? (
          <Trans>Sending, then closing…</Trans>
        ) : (
          <Trans>Sending…</Trans>
        )}
      </p>
    </div>
  )
}

export function ContactTyping({ name }: { name: string }) {
  return (
    <p role="status" className="m-0 flex items-center gap-2 pt-4 text-small text-muted-foreground" data-testid="typing">
      <TypingDots className="gap-0.75 [&>span]:size-1" />
      <Trans>{name} is typing…</Trans>
    </p>
  )
}

export function FoldedLetters({ count: hidden, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-expanded={false}
      className="w-full rounded-sm py-2 text-start text-small text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      data-testid="letters-folded"
    >
      <Plural value={hidden} one="# earlier message" other="# earlier messages" />
    </button>
  )
}
