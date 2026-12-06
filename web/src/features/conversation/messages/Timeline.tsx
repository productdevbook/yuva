import { Trans, useLingui } from "@lingui/react/macro"
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"

import { ErrorLine } from "@/components/common/ErrorLine"
import { SHORTCUTS } from "@/components/common/shortcuts"
import { Button } from "@/components/ui/button"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
  useMessageScroller,
} from "@/components/ui/message-scroller"
import { Skeleton } from "@/components/ui/skeleton"
import { usePendingReplies } from "@/features/conversation/actions"
import { column } from "@/features/conversation/column"
import { useCurrent } from "@/features/conversation/current"
import { ChatMessage } from "@/features/conversation/messages/ChatMessage"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { DayChip, DayMarker, ImportedMarker } from "@/features/conversation/messages/day"
import { EventLine, EventLines } from "@/features/conversation/messages/EventLine"
import { FoldedLetter, Letter } from "@/features/conversation/messages/Letter"
import { Note } from "@/features/conversation/messages/Note"
import { RedactedLine } from "@/features/conversation/messages/Redacted"
import { changedSubjects, chatRows, isLetter, letterRows } from "@/features/conversation/messages/rows"
import { ContactTyping, FoldedLetters, Rated, Sending } from "@/features/conversation/messages/status"
import { useLetters } from "@/features/conversation/messages/useLetters"
import type { ThreadData } from "@/features/conversation/useThread"
import { useLatest } from "@/hooks/use-latest"
import type { Message } from "@/lib/api"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

const Draft = lazy(() => import("@/features/conversation/messages/Draft").then((m) => ({ default: m.Draft })))
const FeedbackMessage = lazy(() =>
  import("@/features/conversation/messages/FeedbackMessage").then((m) => ({ default: m.FeedbackMessage }))
)
const Forward = lazy(() => import("@/features/conversation/messages/Forward").then((m) => ({ default: m.Forward })))
const ForwardDraft = lazy(() =>
  import("@/features/conversation/messages/Forward").then((m) => ({ default: m.ForwardDraft }))
)
const OwnDraftCard = lazy(() =>
  import("@/features/conversation/messages/OwnDraftCard").then((m) => ({ default: m.OwnDraftCard }))
)

function Older({
  root,
  loading,
  onLoad,
}: {
  root: React.RefObject<HTMLDivElement | null>
  loading: boolean
  onLoad: () => void
}) {
  const self = useRef<HTMLDivElement>(null)
  const load = useLatest(onLoad)
  useEffect(() => {
    const el = self.current
    if (!el || loading || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && load.current(), {
      root: root.current,
      rootMargin: "240px 0px 0px 0px",
    })
    io.observe(el)
    return () => io.disconnect()
  }, [root, loading, load])
  return (
    <div ref={self} className="py-1">
      <Button
        variant="plain"
        size="bar"
        className="-ms-2.5"
        onClick={onLoad}
        disabled={loading}
        data-testid="load-older"
      >
        <Trans>Load older messages</Trans>
      </Button>
    </div>
  )
}

function useGutter(viewport: React.RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const el = viewport.current
    const view = el?.closest<HTMLElement>("[data-conversation-id]")
    view?.style.setProperty("--thread-gutter", `${el!.offsetWidth - el!.clientWidth}px`)
  }, [viewport])
}

const draftKeys = {
  edit: SHORTCUTS.editDraft,
  time: SHORTCUTS.changeTime,
  cancel: SHORTCUTS.cancelSchedule,
  again: SHORTCUTS.sendAgain,
}

type Props = {
  thread: ThreadData
  ctx: ThreadContext
  allOpen: boolean
  onAllOpen: () => void
  contactTyping: boolean
  timing: string | null
  onTiming: (id: string | null) => void
  onEdit: (m: Message) => void
  onCancel: (m: Message) => void
  tail?: React.ReactNode
}

export function Timeline(props: Props) {
  return (
    <MessageScrollerProvider autoScroll defaultScrollPosition="end" scrollPreviousItemPeek={0}>
      <Messages {...props} />
    </MessageScrollerProvider>
  )
}

function Messages({
  thread,
  ctx: base,
  allOpen,
  onAllOpen,
  contactTyping,
  timing,
  onTiming,
  onEdit,
  onCancel,
  tail,
}: Props) {
  const { t } = useLingui()
  const { c, name, letters } = useCurrent()
  const me = useSession().membership.member_id
  const { scrollToEnd, scrollToMessage } = useMessageScroller()
  const viewport = useRef<HTMLDivElement>(null)
  const queued = usePendingReplies(c.id)
  const { shown, planned, messages, focusId } = thread
  const current = base.find?.current
  useGutter(viewport)

  const [flashed, setFlashed] = useState<string>()
  const focusLoaded = !!focusId && shown.some((m) => m.id === focusId)
  const flash = focusLoaded && flashed !== focusId ? focusId : undefined
  useEffect(() => {
    if (!focusId || !focusLoaded) return
    scrollToMessage(focusId, { align: "center" })
    const timer = window.setTimeout(() => setFlashed(focusId), 2400)
    return () => window.clearTimeout(timer)
  }, [focusId, focusLoaded, scrollToMessage])
  const ctx = flash && !current ? { ...base, find: { query: base.find?.query ?? "", current: flash } } : base

  const last = shown.at(-1)
  const lastMine = !!last && (last.sent_by ?? last.author).member_id === me
  useEffect(() => {
    if (lastMine || queued.length > 0) scrollToEnd()
  }, [last?.id, lastMine, queued.length, scrollToEnd])
  useEffect(() => {
    if (current) scrollToMessage(current, { align: "center", behavior: "smooth" })
  }, [current, scrollToMessage])

  const stack = useLetters({
    items: shown,
    enabled: letters,
    allOpen,
    focusId,
    current,
    searching: !!base.find?.query,
  })
  const feedbackId = c.kind === "feedback" && !messages.hasNextPage ? thread.inbound[0]?.id : undefined
  const rows = useMemo(
    () => (letters ? letterRows(shown, stack.hidden) : chatRows(shown, feedbackId)),
    [letters, shown, stack.hidden, feedbackId]
  )
  const subjects = useMemo(() => changedSubjects(shown, c.subject), [shown, c.subject])
  const latest = shown.findLast((m) => m.kind === "message" && !m.draft)?.id
  const sending = queued.filter(
    (p) =>
      !thread.items.some(
        (m) => (!!m.client_id && m.client_id === p.clientId) || (!!p.messageId && m.id === p.messageId && !m.draft)
      )
  )

  const onDelete = (m: Message) => (e: React.KeyboardEvent) => {
    if (e.key !== "Delete" || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
    if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return
    if (!ctx.canRemove?.(m)) return
    e.preventDefault()
    ctx.onRemove?.(m)
  }

  const render = (m: Message, first: boolean, last: boolean) => {
    if (m.redacted_at) return <RedactedLine m={m} ctx={ctx} />
    if (m.kind === "event")
      return m.event?.type === "rated" ? <Rated m={m} ctx={ctx} name={name} /> : <EventLine m={m} ctx={ctx} />
    if (m.kind === "note") return <Note m={m} ctx={ctx} name={name} />
    if (m.kind === "forward") return m.draft ? <ForwardDraft m={m} ctx={ctx} /> : <Forward m={m} ctx={ctx} />
    if (m.draft) return <Draft m={m} ctx={ctx} />
    if (m.id === feedbackId && c.feedback) return <FeedbackMessage m={m} ctx={ctx} name={name} feedback={c.feedback} />
    if (isLetter(m))
      return letters && !stack.isOpen(m) ? (
        <FoldedLetter m={m} ctx={ctx} name={name} onOpen={() => stack.toggle(m)} />
      ) : (
        <Letter
          m={m}
          ctx={ctx}
          name={name}
          subject={subjects.get(m.id)}
          latest={m.id === latest}
          onFold={letters ? () => stack.toggle(m) : undefined}
        />
      )
    return <ChatMessage m={m} ctx={ctx} name={name} first={first} last={last} latest={m.id === latest} />
  }

  return (
    <MessageScroller>
      <MessageScrollerViewport ref={viewport} aria-label={t`Messages`} data-testid="thread">
        <MessageScrollerContent className={cn("gap-0 pt-2 pb-6", column)}>
          {messages.hasNextPage && (
            <MessageScrollerItem>
              <Older
                root={viewport}
                loading={messages.isFetchingNextPage}
                onLoad={() => void messages.fetchNextPage()}
              />
            </MessageScrollerItem>
          )}
          {messages.isPending && (
            <MessageScrollerItem className="grid gap-2 pt-4">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-16 w-full" />
            </MessageScrollerItem>
          )}
          <ErrorLine error={messages.error} />
          {rows.map((r) => (
            <MessageScrollerItem
              key={r.key}
              messageId={r.key}
              onKeyDown={r.kind === "message" ? onDelete(r.m) : undefined}
            >
              {r.kind === "message" ? (
                <Suspense fallback={null}>{render(r.m, r.first, r.last)}</Suspense>
              ) : r.kind === "events" ? (
                <EventLines items={r.items} ctx={ctx} />
              ) : r.kind === "day" ? (
                <DayMarker iso={r.iso} />
              ) : r.kind === "imported" ? (
                <ImportedMarker />
              ) : (
                <FoldedLetters count={stack.hiddenCount} onOpen={onAllOpen} />
              )}
            </MessageScrollerItem>
          ))}
          {planned.map((m, i) => (
            <MessageScrollerItem key={m.id} messageId={m.id} className="pt-3">
              <Suspense fallback={null}>
                <OwnDraftCard
                  m={m}
                  keys={i === 0 ? draftKeys : undefined}
                  timeOpen={timing === m.id}
                  onTimeOpenChange={(open) => onTiming(open ? m.id : null)}
                  onEdit={onEdit}
                  onCancel={onCancel}
                />
              </Suspense>
            </MessageScrollerItem>
          ))}
          {sending.map((p) => (
            <MessageScrollerItem key={p.key}>
              <Sending p={p} />
            </MessageScrollerItem>
          ))}
          {tail && <MessageScrollerItem>{tail}</MessageScrollerItem>}
          {contactTyping && (
            <MessageScrollerItem>
              <ContactTyping name={name.split(" ")[0]} />
            </MessageScrollerItem>
          )}
        </MessageScrollerContent>
      </MessageScrollerViewport>
      {!letters && <DayChip items={shown} root={viewport} />}
      <MessageScrollerButton
        aria-label={t`Go to the latest message`}
        title={t`Go to the latest message`}
        className="z-10"
        data-testid="to-latest"
      />
    </MessageScroller>
  )
}
