const PICKS = ["labels", "priority", "progress", "move"] as const
const LINKS = ["incident", "idea", "createIssue", "linkIssue", "discussion"] as const

export type Pick = (typeof PICKS)[number]
export type LinkKind = (typeof LINKS)[number]

export type Open =
  | null
  | "assign"
  | "snooze"
  | "merge"
  | "print"
  | Pick
  | LinkKind
  | { forward: string | undefined }
  | "transcript"
  | "tags"
  | { unsubscribe: string }
  | { split: string }

export function isPick(open: Open): open is Pick {
  return (PICKS as readonly unknown[]).includes(open)
}

export function isLink(open: Open): open is LinkKind {
  return (LINKS as readonly unknown[]).includes(open)
}
