import { channelLink } from "@/features/broadcasts/deliverability"
import type { Doc } from "@/features/designs/doc"
import { designLink } from "@/features/designs/designQueries"
import { missing, versions } from "@/features/designs/versions"
import type { Broadcast, BroadcastReviewItem, BroadcastReviewKey, BroadcastReviewStatus } from "@/lib/api"

export type Spot =
  | "trigger"
  | "sender"
  | "audience"
  | "content"
  | "options"
  | "pace"
  | "hours"
  | "test"
  | "approval"
  | `rule-${number}`

export type Fix = { spot: Spot } | { to: string }

const ORDER: BroadcastReviewKey[] = [
  "approval",
  "trigger",
  "basis",
  "sender_identity",
  "sender_ready",
  "deliverability",
  "audience_nonempty",
  "audience_rules",
  "design",
  "subject",
  "translations",
  "merge_fields",
  "html_size",
  "links",
  "images_alt",
  "click_tracking",
  "daily_cap",
  "pace",
  "send_window",
  "ses_tenant",
  "test_sent",
]

export function ruleOf(item: BroadcastReviewItem) {
  return item.key === "audience_rules" ? Number(/^rule (\d+) /.exec(item.detail ?? "")?.[1]) || 0 : 0
}

export function fixOf(b: Broadcast, item: BroadcastReviewItem, doc?: Doc): Fix | null {
  switch (item.key) {
    case "sender_identity":
      return { to: `/settings/inboxes/${b.inbox_id}` }
    case "trigger":
      return { spot: "trigger" }
    case "basis":
      return { spot: "audience" }
    case "sender_ready":
      return { spot: "sender" }
    case "deliverability":
      return b.channel_id ? { to: channelLink(b.inbox_id, b.channel_id, "deliverability") } : { spot: "sender" }
    case "approval":
      return { spot: "approval" }
    case "signoff":
      return null
    case "audience_nonempty":
      return { spot: "audience" }
    case "audience_rules": {
      const rule = ruleOf(item)
      return { spot: rule ? `rule-${rule}` : "audience" }
    }
    case "design":
    case "subject":
      return { spot: "content" }
    case "merge_fields":
    case "message_block":
    case "html_size":
    case "links":
    case "images_alt":
      return b.design_id ? { to: designLink(b.design_id) } : { spot: "content" }
    case "click_tracking":
      return { spot: "options" }
    case "ses_tenant":
      return { to: `/settings/inboxes/${b.inbox_id}` }
    case "test_sent":
      return { spot: "test" }
    case "pace":
      return { spot: "pace" }
    case "send_window":
      return { spot: "hours" }
    case "daily_cap":
      return null
    case "translations": {
      const gap = doc && b.design_id ? versions(doc).find((tag, i) => i > 0 && missing(doc, tag).length > 0) : undefined
      return gap && b.design_id
        ? { to: `${designLink(b.design_id)}?lang=${encodeURIComponent(gap)}` }
        : { spot: "content" }
    }
  }
}

export type Part = "sender" | "audience" | "content" | "subject"

export const PART_OF: Partial<Record<BroadcastReviewKey, Part>> = {
  approval: "sender",
  sender_identity: "sender",
  sender_ready: "sender",
  deliverability: "sender",
  ses_tenant: "sender",
  audience_nonempty: "audience",
  audience_rules: "audience",
  trigger: "audience",
  basis: "audience",
  design: "content",
  merge_fields: "content",
  html_size: "content",
  links: "content",
  images_alt: "content",
  translations: "content",
  subject: "subject",
}

export const RANK = { blocking: 0, warning: 1, ok: 2 } as const

export function worstOf(items: BroadcastReviewItem[]): BroadcastReviewStatus {
  return items.reduce<BroadcastReviewStatus>((w, it) => (RANK[it.status] < RANK[w] ? it.status : w), "ok")
}

export function byUrgency(items: BroadcastReviewItem[]) {
  return items.toSorted((x, y) => RANK[x.status] - RANK[y.status] || ORDER.indexOf(x.key) - ORDER.indexOf(y.key))
}
