export type MoreView = "more" | "priority" | "labels" | "move" | "progress" | "link"

export type OpenMenu = "snooze" | "hand" | "sla" | MoreView | null

export type Dialog =
  | { kind: "forward"; messageId?: string }
  | { kind: "incident" }
  | { kind: "idea"; fresh?: boolean }
  | { kind: "discussion" }
  | { kind: "issue"; mode: "create" | "link" }
  | null

const MORE: readonly string[] = ["more", "priority", "labels", "move", "progress", "link"]

export function isMore(menu: OpenMenu): menu is MoreView {
  return menu !== null && MORE.includes(menu)
}
