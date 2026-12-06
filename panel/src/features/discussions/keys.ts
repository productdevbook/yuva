import { SHORTCUTS } from "@/lib/shortcuts"

export const THREAD_KEYS = {
  next: SHORTCUTS.next,
  previous: SHORTCUTS.previous,
  reply: SHORTCUTS.reply,
  replyTo: "q",
  answer: "a",
  approve: "y",
  hide: "h",
  spam: SHORTCUTS.spam,
  title: "e",
  lock: "l",
  page: "w",
} as const
