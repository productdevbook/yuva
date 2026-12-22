import { Trans, useLingui } from "@lingui/react/macro"
import { MessageSquareIcon } from "lucide-react"
import { Suspense, useEffect, useMemo, useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { firstName } from "@/features/conversation/actions"
import { useCurrent } from "@/features/conversation/current"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { EventRow } from "@/features/conversation/messages/Events"
import { FallbackLine, type ChatFallback } from "@/features/conversation/messages/fallback"
import { ContactTyping, Sending } from "@/features/conversation/messages/lines"
import { TimelineRow } from "@/features/conversation/messages/Row"
import { changedSubjects, chatRows, type Row } from "@/features/conversation/messages/rows"
import { useLetters } from "@/features/conversation/messages/useLetters"
import { usePendingReplies } from "@/features/conversation/outbox"
import type { ThreadData } from "@/features/conversation/useThread"
import { useLatest } from "@/hooks/use-latest"
import type { Message } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"
import { sourceOf, useSourceText } from "@/lib/source"

const PlannedDraft = lazy(() =>
  import("@/features/conversation/messages/PlannedDraft").then((m) => ({ default: m.PlannedDraft }))
)

function Older({ loading, onLoad }: { loading: boolean; onLoad: () => void }) {
  const self = useRef<HTMLDivElement>(null)
  const load = useLatest(onLoad)
  useEffect(() => {
    const el = self.current
    if (!el || loading || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && load.current(), {
      rootMargin: "240px 0px 0px 0px",
    })
    io.observe(el)
    return () => io.disconnect()
  }, [loading, load])
  return (
    <div ref={self} className="flex justify-center py-2">
      <Button variant="ghost" size="sm" onClick={onLoad} disabled={loading}>
        <Trans>Load older messages</Trans>
      </Button>
    </div>
  )
}

function scrollToMessage(id: string, behavior: ScrollBehavior = "auto") {
  document.querySelector(`[data-row-key="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center", behavior })
}

function scrollToEnd() {
  const thread = document.querySelector<HTMLElement>("[data-thread-scroll]")
  const page = document.scrollingElement ?? document.documentElement
  for (const box of [thread, page]) box?.scrollTo({ top: box.scrollHeight })
}

function useScrolling(thread: ThreadData, queued: number, current?: string) {
  const me = useSession().membership.member_id
  const { shown, focusId } = thread
  const [flashed, setFlashed] = useState<string>()
  const found = !!focusId && shown.some((m) => m.id === focusId)
  useEffect(() => {
    if (!focusId || !found) return
    scrollToMessage(focusId)
    const timer = window.setTimeout(() => setFlashed(focusId), 2400)
    return () => window.clearTimeout(timer)
  }, [focusId, found])
  const last = shown.at(-1)
  const lastMine = !!last && (last.sent_by ?? last.author).member_id === me
  const opened = useRef(false)
  useEffect(() => {
    if (!last?.id) return
    if (!opened.current) {
      opened.current = true
      if (!focusId) requestAnimationFrame(scrollToEnd)
    } else if (lastMine || queued > 0) scrollToEnd()
  }, [last?.id, lastMine, queued, focusId])
  useEffect(() => {
    if (current) scrollToMessage(current, "smooth")
  }, [current])
  return found && flashed !== focusId ? focusId : undefined
}

function spacing(row: Row) {
  return row.kind === "message" ? "pt-4" : "pt-3"
}

type Props = {
  thread: ThreadData
  ctx: ThreadContext
  allOpen: boolean
  onAllOpen: () => void
  contactTyping: boolean
  fallback?: ChatFallback
  timing: string | null
  onTiming: (id: string | null) => void
  onEdit: (m: Message) => void
  onCancel: (m: Message) => void
}

function Messages({
  thread,
  ctx: base,
  allOpen,
  onAllOpen,
  contactTyping,
  fallback,
  timing,
  onTiming,
  onEdit,
  onCancel,
}: Props) {
  const { t } = useLingui()
  const { c, name, letters, channel } = useCurrent()
  const sourceText = useSourceText()
  const source = sourceOf(c, channel)
  const { shown, planned, messages, focusId } = thread
  const current = base.find?.current
  const queued = usePendingReplies(c.id)
  const flash = useScrolling(thread, queued.length, current)
  const ctx = flash && !current ? { ...base, find: { query: base.find?.query ?? "", current: flash } } : base
  const stack = useLetters({
    items: shown,
    enabled: letters,
    allOpen,
    focusId,
    current,
    searching: !!base.find?.query,
  })
  const feedbackId = c.kind === "feedback" && !messages.hasNextPage ? thread.inbound[0]?.id : undefined
  const rows = useMemo(() => chatRows(shown, feedbackId, stack.hidden), [shown, stack.hidden, feedbackId])
  const live = c.channel_kind === "chat" || c.channel_kind === "app"
  const subjects = useMemo(
    () => (live ? new Map<string, string>() : changedSubjects(shown, c.subject)),
    [shown, c.subject, live]
  )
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
  return (
    <div role="log" aria-label={t`Messages`} className="flex flex-col">
      {messages.hasNextPage && (
        <Older loading={messages.isFetchingNextPage} onLoad={() => void messages.fetchNextPage()} />
      )}
      {messages.isPending && (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-16 w-2/3" />
          <Skeleton className="ms-auto h-16 w-2/3" />
        </div>
      )}
      <ErrorAlert error={messages.error} onRetry={() => void messages.refetch()} />
      {!messages.hasNextPage && shown[0]?.direction === "in" && (
        <EventRow icon={<MessageSquareIcon />} time={shown[0].created_at}>
          <span className="font-medium text-foreground">{name}</span>{" "}
          {source ? t`started the conversation from ${sourceText[source]}` : t`started the conversation`}
        </EventRow>
      )}
      {rows.map((r) => (
        <div
          key={r.key}
          data-row-key={r.key}
          className={spacing(r)}
          onKeyDown={r.kind === "message" ? onDelete(r.m) : undefined}
        >
          <TimelineRow
            row={r}
            ctx={ctx}
            stack={stack}
            subjects={subjects}
            latest={latest}
            feedbackId={feedbackId}
            onAllOpen={onAllOpen}
          />
        </div>
      ))}
      {planned.map((m) => (
        <div key={m.id} data-row-key={m.id} className="pt-4">
          <Suspense fallback={null}>
            {" "}
            <PlannedDraft
              m={m}
              timing={timing === m.id}
              onTiming={(open) => onTiming(open ? m.id : null)}
              onEdit={() => onEdit(m)}
              onCancel={() => onCancel(m)}
            />
          </Suspense>
        </div>
      ))}
      {sending.map((p) => (
        <div key={p.key} data-row-key={p.key} className="pt-4">
          <Sending p={p} />
        </div>
      ))}
      {fallback && (
        <div className="pt-4">
          <FallbackLine name={name} fallback={fallback} />
        </div>
      )}
      {contactTyping && (
        <div className="pt-4">
          <ContactTyping name={firstName(name)} />
        </div>
      )}
    </div>
  )
}

export function Timeline(props: Props) {
  return <Messages {...props} />
}
