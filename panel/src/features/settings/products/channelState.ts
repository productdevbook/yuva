import type { Channel } from "@/lib/api"

type SesState = NonNullable<NonNullable<Channel["email"]>["ses"]>["state"]

type ChannelStateName = "ok" | "receive" | "unproven" | "taken" | "paused" | "identity_missing" | "error"

export function channelState(ch: Channel): ChannelStateName {
  if (ch.kind !== "email") return "ok"
  const proof = ch.email?.verification
  if (proof && proof.state !== "verified") return proof.problem === "taken" ? "taken" : "unproven"
  if (!ch.email?.smtp) return "receive"
  const ses: SesState | undefined = ch.email.ses?.state
  return ses === "paused" || ses === "identity_missing" || ses === "error" ? ses : "ok"
}

export function sendingFailure(ch: Channel) {
  return ch.sending?.state === "failing" ? ch.sending : undefined
}

export type ChannelTab = "settings" | "replies" | "deliverability" | "install" | "keys"

export function channelTabLink(ch: Channel, tab: ChannelTab) {
  const base = `/settings/inboxes/${ch.inbox_id}/channels/${ch.id}`
  return tab === "settings" ? base : `${base}#${tab}`
}

export function needsAttention(ch: Channel) {
  return !!sendingFailure(ch) || channelState(ch) !== "ok"
}

export function channelDomain(channels: Channel[] | undefined) {
  const chat = channels?.find((c) => c.chat)?.chat?.allowed_origins[0]
  if (chat) {
    try {
      return new URL(chat).hostname.replace(/^www\./, "")
    } catch {
      return chat
    }
  }
  const mail = channels?.find((c) => c.email)?.email?.address
  return mail ? mail.slice(mail.lastIndexOf("@") + 1) : ""
}

export function channelFix(ch: Channel): ChannelTab | null {
  const state = channelState(ch)
  if (state === "ok") return null
  return state === "identity_missing" || state === "paused" || state === "error" ? "deliverability" : "settings"
}
