import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowDownIcon } from "lucide-react"
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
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
import { firstName } from "@/features/conversation/actions"
import { column } from "@/features/conversation/column"
import { useCurrent } from "@/features/conversation/current"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { FallbackLine, type ChatFallback } from "@/features/conversation/messages/fallback"
import { ContactTyping, Sending } from "@/features/conversation/messages/lines"
import { TimelineRow } from "@/features/conversation/messages/Row"
import { changedSubjects, chatRows, type Row } from "@/features/conversation/messages/rows"
import { useLetters } from "@/features/conversation/messages/useLetters"
import { usePendingReplies } from "@/features/conversation/outbox"
import type { ThreadData } from "@/features/conversation/useThread"
import { useLatest } from "@/hooks/use-latest"
import type { Message } from "@/lib/api"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

const PlannedDraft = lazy(() =>
  import("@/features/conversation/messages/PlannedDraft").then((m) => ({ default: m.PlannedDraft }))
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
    <div ref={self} className="flex justify-center py-2">
      <Button variant="ghost" size="sm" onClick={onLoad} disabled={loading}>
        <Trans>Load older messages</Trans>
      </Button>
    </div>
  )
}

function useScrolling(thread: ThreadData, queued: number, current?: string) {
  const me = useSession().membership.member_id
  const { scrollToEnd, scrollToMessage } = useMessageScroller()
  const { shown, focusId } = thread
  const [flashed, setFlashed] = useState<string>()
  const found = !!focusId && shown.some((m) => m.id === focusId)
  useEffect(() => {
    if (!focusId || !found) return
    scrollToMessage(focusId, { align: "center" })
    const timer = window.setTimeout(() => setFlashed(focusId), 2400)
    return () => window.clearTimeout(timer)
  }, [focusId, found, scrollToMessage])
  const last = shown.at(-1)
  const lastMine = !!last && (last.sent_by ?? last.author).member_id === me
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current && (lastMine || queued > 0)) scrollToEnd()
    if (last?.id) opened.current = true
  }, [last?.id, lastMine, queued, scrollToEnd])
  useEffect(() => {
    if (current) scrollToMessage(current, { align: "center", behavior: "smooth" })
  }, [current, scrollToMessage])
  return found && flashed !== focusId ? focusId : undefined
}

function spacing(row: Row) {
  if (row.kind !== "message") return "py-3"
  return row.first ? "pt-5" : "pt-2"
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
  const { c, name, letters } = useCurrent()
  const viewport = useRef<HTMLDivElement>(null)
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
    <MessageScroller>
      <MessageScrollerViewport ref={viewport} aria-label={t`Messages`}>
        <MessageScrollerContent className={cn(column, "gap-0 py-6")}>
          {messages.hasNextPage && (
            <Older root={viewport} loading={messages.isFetchingNextPage} onLoad={() => void messages.fetchNextPage()} />
          )}
          {messages.isPending && (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-16 w-2/3" />
              <Skeleton className="ms-auto h-16 w-2/3" />
            </div>
          )}
          <ErrorAlert error={messages.error} onRetry={() => void messages.refetch()} />
          {rows.map((r) => (
            <MessageScrollerItem
              key={r.key}
              messageId={r.key}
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
            </MessageScrollerItem>
          ))}
          {planned.map((m) => (
            <MessageScrollerItem key={m.id} messageId={m.id} className="pt-4">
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
            </MessageScrollerItem>
          ))}
          {sending.map((p) => (
            <MessageScrollerItem key={p.key} messageId={p.key} className="pt-4">
              <Sending p={p} />
            </MessageScrollerItem>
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
        </MessageScrollerContent>
      </MessageScrollerViewport>
      <MessageScrollerButton aria-label={t`Go to the latest message`}>
        <ArrowDownIcon />
      </MessageScrollerButton>
    </MessageScroller>
  )
}

export function Timeline(props: Props) {
  return (
    <MessageScrollerProvider autoScroll defaultScrollPosition="end" scrollPreviousItemPeek={0}>
      <Messages {...props} />
    </MessageScrollerProvider>
  )
}
