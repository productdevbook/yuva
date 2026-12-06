import { useSyncExternalStore } from "react"

import type { DesignPick } from "@/components/common/designChoice"
import type { HelpPick } from "@/features/conversation/composer/ArticlePicker"
import type { MacroPick } from "@/features/conversation/macros"

type ReplyDraft = {
  body: string
  mode: "message" | "note"
  files: File[]
  articles: HelpPick[]
  macro?: MacroPick
  cc?: string[]
  bcc?: string[]
  design?: DesignPick
  from?: string
  suggestionId?: string
}

const drafts = new Map<string, ReplyDraft>()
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

export function writeDraft(id: string, d: ReplyDraft) {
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
