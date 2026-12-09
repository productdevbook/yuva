import { Suspense } from "react"

import { useCurrent } from "@/features/conversation/current"
import { ChatMessage } from "@/features/conversation/messages/ChatMessage"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { EventLine, EventLines } from "@/features/conversation/messages/Events"
import { FoldedLetter } from "@/features/conversation/messages/Letter"
import { MailMessage } from "@/features/conversation/messages/MailMessage"
import { DayMarker, FoldedLetters, ImportedMarker, Rated, RedactedLine } from "@/features/conversation/messages/lines"
import { Note } from "@/features/conversation/messages/Note"
import { isLetter, isWide, type Row } from "@/features/conversation/messages/rows"
import type { useLetters } from "@/features/conversation/messages/useLetters"
import type { Message } from "@/lib/api"
import { lazy } from "@/lib/lazy"

const Draft = lazy(() => import("@/features/conversation/messages/Draft").then((m) => ({ default: m.Draft })))
const FeedbackMessage = lazy(() =>
  import("@/features/conversation/messages/FeedbackMessage").then((m) => ({ default: m.FeedbackMessage }))
)
const Forward = lazy(() => import("@/features/conversation/messages/Forward").then((m) => ({ default: m.Forward })))

type Shown = {
  ctx: ThreadContext
  stack: ReturnType<typeof useLetters>
  subjects: Map<string, string>
  latest?: string
  feedbackId?: string
}

function MessageRow({ m, first, ctx, stack, subjects, latest, feedbackId }: Shown & { m: Message; first: boolean }) {
  const { c, name, letters } = useCurrent()
  if (m.redacted_at) return <RedactedLine m={m} ctx={ctx} />
  if (m.kind === "event")
    return m.event?.type === "rated" ? <Rated m={m} ctx={ctx} name={name} /> : <EventLine m={m} ctx={ctx} />
  if (m.kind === "note") return <Note m={m} ctx={ctx} name={name} />
  if (m.kind === "forward") return <Forward m={m} ctx={ctx} />
  if (m.draft) return <Draft m={m} ctx={ctx} />
  if (m.id === feedbackId && c.feedback) return <FeedbackMessage m={m} ctx={ctx} name={name} feedback={c.feedback} />
  if (!isLetter(m)) return <ChatMessage m={m} ctx={ctx} name={name} first={first} latest={m.id === latest} />
  const foldable = letters && isWide(m)
  if (foldable && !stack.isOpen(m)) return <FoldedLetter m={m} ctx={ctx} name={name} onOpen={() => stack.toggle(m)} />
  return (
    <MailMessage
      m={m}
      ctx={ctx}
      name={name}
      first={first}
      subject={subjects.get(m.id)}
      latest={m.id === latest}
      onFold={foldable ? () => stack.toggle(m) : undefined}
    />
  )
}

export function TimelineRow({ row, onAllOpen, ...shown }: Shown & { row: Row; onAllOpen: () => void }) {
  switch (row.kind) {
    case "message":
      return (
        <Suspense fallback={null}>
          <MessageRow m={row.m} first={row.first} {...shown} />
        </Suspense>
      )
    case "events":
      return <EventLines items={row.items} ctx={shown.ctx} />
    case "day":
      return <DayMarker iso={row.iso} />
    case "imported":
      return <ImportedMarker />
    case "fold":
      return <FoldedLetters count={shown.stack.hiddenCount} onOpen={onAllOpen} />
  }
}
