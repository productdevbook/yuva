import { useState } from "react"

import { catchAllDomain, fromProblem, useOwnSenders } from "@/components/common/FromPicker"
import { useMessages } from "@/features/conversation/queries"
import { ApiError, type Conversation, type Message } from "@/lib/api"
import { useChannelMap } from "@/lib/workspace"

function mailAddresses(items: Message[], domain?: string) {
  if (!domain) return { sentFrom: "", wroteTo: "" }
  const mails = items.filter((m) => !m.draft && m.kind === "message" && m.email)
  const sent = mails.find((m) => m.direction === "out" && m.email?.from)
  const received = mails.findLast(
    (m) => m.direction !== "out" && m.email?.to.some((a) => a.toLowerCase().endsWith(`@${domain}`))
  )
  return {
    sentFrom: sent?.email?.from.toLowerCase() ?? "",
    wroteTo: received?.email?.to.find((a) => a.toLowerCase().endsWith(`@${domain}`))?.toLowerCase() ?? "",
  }
}

const FROM_ERRORS = ["from_not_allowed", "email_no_sender"]

export function fromError(error: unknown) {
  return error instanceof ApiError && error.code && FROM_ERRORS.includes(error.code) ? error : undefined
}

export function useSender(c: Conversation, emailTo: string | undefined, typed: string | null, draftFrom: string) {
  const channel = useChannelMap().get(c.channel_id ?? "")
  const senders = useOwnSenders(emailTo && c.channel_id ? [c.channel_id] : [])
  const [picked, pick] = useState("")
  const domain = catchAllDomain(channel)
  const catchAll = !!domain && !!emailTo
  const thread = useMessages(catchAll ? c.id : undefined)
  const { sentFrom, wroteTo } = mailAddresses(thread.data?.pages.flatMap((p) => p.items) ?? [], domain)
  const channelFrom = channel?.email?.from_address?.toLowerCase() ?? ""
  const fallback = sentFrom || wroteTo || channelFrom
  const chosen = typed !== null ? typed.trim() : draftFrom
  const own = senders.map((a) => a.address.toLowerCase())
  const problem = catchAll ? fromProblem(chosen, domain, own) : undefined
  const missing = catchAll && !chosen && !fallback
  return {
    channel,
    senders,
    picked,
    pick,
    domain: catchAll ? domain : undefined,
    fallback,
    chosen,
    problem,
    missing,
    blocked: !!problem || missing,
    value: typed ?? (draftFrom || fallback),
    options: [...new Set([...own, sentFrom, wroteTo, channelFrom].filter(Boolean))],
    kept: catchAll ? chosen : "",
    address: catchAll ? chosen || undefined : senders.find((a) => a.address === picked)?.address,
    offered: !!emailTo && (catchAll || senders.length > 0),
  }
}

export type Sender = ReturnType<typeof useSender>
