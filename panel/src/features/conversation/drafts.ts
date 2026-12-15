import { useSyncExternalStore } from "react"

import type { DesignPick } from "@/features/conversation/design"
import type { HelpPick } from "@/features/conversation/composer/fields"
import type { MacroPick } from "@/features/conversation/macros"

type ReplyDraft = {
  body: string
  mode: "message" | "note"
  files: File[]
  articles: HelpPick[]
  macro?: MacroPick
  to?: string | null
  cc?: string[]
  bcc?: string[]
  design?: DesignPick
  from?: string
  suggestionId?: string
}

type KeptDraft = Pick<ReplyDraft, "body" | "mode">

const KEY = "reply-drafts"

function readKept(): Record<string, KeptDraft> {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "{}") as Record<string, KeptDraft>
  } catch {
    return {}
  }
}

function keep(id: string, d?: KeptDraft) {
  const { [id]: before, ...rest } = readKept()
  if (!before && !d) return
  try {
    sessionStorage.setItem(KEY, JSON.stringify(d ? { ...rest, [id]: d } : rest))
  } catch {
    // Storage can be full or blocked; the draft then lasts until the page is reloaded.
  }
}

const drafts = new Map<string, ReplyDraft>(
  Object.entries(readKept()).map(([id, d]) => [id, { ...d, files: [], articles: [] }])
)
const revisions = new Map<string, number>()
const draftListeners = new Set<() => void>()

function subscribeDrafts(l: () => void) {
  draftListeners.add(l)
  return () => {
    draftListeners.delete(l)
  }
}

export function readDraft(id: string): ReplyDraft {
  return drafts.get(id) ?? { body: "", mode: "message", files: [], articles: [] }
}

export function writeDraft(id: string, d: ReplyDraft, reloads = false) {
  keep(id, reloads && d.body.trim() ? { body: d.body, mode: d.mode } : undefined)
  const before = drafts.get(id)?.body ?? ""
  if (d.body === "" && d.files.length === 0 && d.articles.length === 0 && !d.macro && !d.design && d.mode === "message")
    drafts.delete(id)
  else drafts.set(id, d)
  if (before !== d.body) draftListeners.forEach((l) => l())
}

export function touchDraft(id: string) {
  revisions.set(id, (revisions.get(id) ?? 0) + 1)
  draftListeners.forEach((l) => l())
}

export function useDraftText(id: string) {
  return useSyncExternalStore(subscribeDrafts, () =>
    drafts.get(id)?.mode === "message" ? (drafts.get(id)?.body.trim() ?? "") : ""
  )
}

export function useDraftRevision(id: string) {
  return useSyncExternalStore(subscribeDrafts, () => revisions.get(id) ?? 0)
}
