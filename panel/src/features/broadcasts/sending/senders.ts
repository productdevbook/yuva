import { useQueries } from "@tanstack/react-query"

import { channelsQuery } from "@/features/broadcasts/listQueries"
import { senderState } from "@/features/broadcasts/sender"
import type { Channel, InboxSender } from "@/lib/api"
import { useProducts, type Product } from "@/lib/products"
import { useSession } from "@/lib/session"

export type SenderStatus = "ready" | "no_channel" | "no_smtp" | "no_from" | "no_footer"

export type SenderRow = { product: Product; channel?: Channel; channels: Channel[]; status: SenderStatus }

export function footerComplete(s: InboxSender) {
  return !!(s.legal_name?.trim() && s.postal_address?.trim() && s.contact?.trim())
}

export function pickSender(channels: Channel[]) {
  const mail = channels.filter((c) => c.kind === "email")
  const ready = mail.filter((c) => senderState(c) === "ready")
  return ready.find((c) => c.email?.broadcast_smtp?.host) ?? ready[0] ?? mail[0]
}

export function statusOf(product: Product, channel: Channel | undefined): SenderStatus {
  if (!channel) return "no_channel"
  const state = senderState(channel)
  if (state !== "ready") return state
  return footerComplete(product.inbox.sender) ? "ready" : "no_footer"
}

export function useSenderRows(): SenderRow[] | undefined {
  const { workspaceId: ws } = useSession()
  const products = useProducts()
  const results = useQueries({ queries: (products ?? []).map((p) => channelsQuery(ws, p.inbox.id)) })
  if (!products || results.some((r) => !r.data)) return undefined
  return products.map((product, i) => {
    const channels = results[i].data ?? []
    const channel = pickSender(channels)
    return { product, channel, channels, status: statusOf(product, channel) }
  })
}
