import { useEffect, useMemo } from "react"
import { useSearchParams } from "react-router"

import { withoutTurns } from "@/features/conversation/messages/turns"
import { isOwnDraft, isShownDraft } from "@/features/conversation/ownDraft"
import { useMessages } from "@/features/conversation/queries"
import type { Channel, Contact, Conversation } from "@/lib/api"
import { useSession } from "@/lib/session"

export function useThread(c: Conversation, contact: Contact | undefined, channel: Channel | undefined) {
  const me = useSession().membership.member_id
  const messages = useMessages(c.id)
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = messages
  const focusId = useSearchParams()[0].get("m") ?? undefined
  const items = useMemo(
    () => (messages.data?.pages ?? []).toReversed().flatMap((p) => p.items.toReversed()),
    [messages.data]
  )
  const missing = !!focusId && !!messages.data && !items.some((m) => m.id === focusId)
  useEffect(() => {
    if (missing && hasNextPage && !isFetchingNextPage) void fetchNextPage()
  }, [missing, hasNextPage, isFetchingNextPage, fetchNextPage])
  const parts = useMemo(() => {
    const suggestion = items.findLast((m) => m.draft && m.kind !== "forward" && !isOwnDraft(m, me))
    const shown = withoutTurns(items.filter((m) => m !== suggestion && !isOwnDraft(m, me)))
    const planned = items
      .filter((m) => isShownDraft(m, me))
      .toSorted((a, b) => (a.scheduled_at ?? "~").localeCompare(b.scheduled_at ?? "~"))
    return { suggestion, shown, planned }
  }, [items, me])
  const inbound = parts.shown.filter((m) => m.kind === "message" && !m.draft && m.direction !== "out")
  const emails = contact?.emails.map((e) => e.toLowerCase()) ?? []
  const lastMail = inbound.findLast(
    (m) => m.author.type === "contact" && !!m.email?.from && emails.includes(m.email.from.toLowerCase())
  )
  const emailTo = channel?.kind === "email" ? (lastMail?.email?.from ?? contact?.emails[0]) : undefined
  return {
    ...parts,
    messages,
    items,
    inbound,
    focusId,
    lastMail,
    emailTo,
    undeliverable: !!emailTo && !!contact?.undeliverable.some((u) => u.email === emailTo),
  }
}

export type ThreadData = ReturnType<typeof useThread>
