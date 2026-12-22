import { useSyncExternalStore } from "react"

import type { Source } from "@/features/conversation/ai/source"
import type { Taken } from "@/features/conversation/ai/taken"
import type { DesignPick } from "@/features/conversation/design"
import type { HelpPick } from "@/features/conversation/composer/fields"
import type { MacroPick } from "@/features/conversation/macros"
import type { SavedFile } from "@/lib/api"
import { memberStore } from "@/lib/memberData"
import { useSession } from "@/lib/session"

type ReplyDraft = {
  body: string
  mode: "message" | "note"
  files: File[]
  savedFiles: SavedFile[]
  articles: HelpPick[]
  macro?: MacroPick
  to?: string | null
  cc?: string[]
  bcc?: string[]
  design?: DesignPick
  from?: string
  taken?: Taken[]
  source?: Source
  savedId?: string
  stored?: boolean
}

type KeptDraft = Omit<ReplyDraft, "files" | "savedFiles" | "articles" | "macro">

const KEY = "reply-drafts"

export const draftKey = (memberId: string, conversationId: string) => `${memberId}:${conversationId}`

export function useDraftKey(conversationId: string) {
  return draftKey(useSession().membership.member_id, conversationId)
}

function readKept(): Record<string, KeptDraft> {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "{}") as Record<string, KeptDraft>
  } catch {
    return {}
  }
}

function keep(key: string, d?: KeptDraft) {
  const { [key]: before, ...rest } = readKept()
  if (!before && !d) return
  try {
    sessionStorage.setItem(KEY, JSON.stringify(d ? { ...rest, [key]: d } : rest))
  } catch {
    // Storage can be full or blocked; the draft then lasts until the page is reloaded.
  }
}

const drafts = new Map<string, ReplyDraft>(
  Object.entries(readKept()).map(([key, d]) => [key, { ...d, files: [], savedFiles: [], articles: [] }])
)
const revisions = new Map<string, number>()
const draftListeners = new Set<() => void>()

memberStore({
  clear: () => {
    drafts.clear()
    revisions.clear()
  },
})

function subscribeDrafts(l: () => void) {
  draftListeners.add(l)
  return () => {
    draftListeners.delete(l)
  }
}

export function readDraft(key: string): ReplyDraft {
  return drafts.get(key) ?? { body: "", mode: "message", files: [], savedFiles: [], articles: [] }
}

export function writeDraft(key: string, d: ReplyDraft, kept?: KeptDraft) {
  keep(key, kept?.body.trim() ? kept : undefined)
  const before = drafts.get(key)?.body ?? ""
  const added = d.files.length + d.savedFiles.length + d.articles.length > 0 || !!d.macro || !!d.design
  if (d.body === "" && !added && d.mode === "message") drafts.delete(key)
  else drafts.set(key, d)
  if (before !== d.body) draftListeners.forEach((l) => l())
}

export function touchDraft(key: string) {
  revisions.set(key, (revisions.get(key) ?? 0) + 1)
  draftListeners.forEach((l) => l())
}

export function useDraftText(conversationId: string) {
  const key = useDraftKey(conversationId)
  return useSyncExternalStore(subscribeDrafts, () =>
    drafts.get(key)?.mode === "message" ? (drafts.get(key)?.body.trim() ?? "") : ""
  )
}

export function useDraftRevision(conversationId: string) {
  const key = useDraftKey(conversationId)
  return useSyncExternalStore(subscribeDrafts, () => revisions.get(key) ?? 0)
}
