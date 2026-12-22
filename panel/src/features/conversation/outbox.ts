import { useSyncExternalStore } from "react"

import type { Taken } from "@/features/conversation/ai/taken"
import type { HelpPick } from "@/features/conversation/composer/fields"
import { pickKey, type DesignPick } from "@/features/conversation/design"
import { readDraft, touchDraft, writeDraft } from "@/features/conversation/drafts"
import type { MacroPick } from "@/features/conversation/macros"
import { adoptDraft } from "@/features/conversation/ownDraft"
import type { Attachment, Message, MessageFormat, SavedFile } from "@/lib/api"
import { withoutPictures } from "@/lib/mailBody"

export type SendRequest = {
  body: string
  files: File[]
  savedFiles?: SavedFile[]
  close: boolean
  suggestion?: Message
  taken?: Taken[]
  articles?: HelpPick[]
  macro?: MacroPick
  format?: MessageFormat
  to?: string
  toChosen?: string | null
  cc?: string[]
  bcc?: string[]
  signature?: boolean
  fromAddress?: string
  draftFrom?: string
  draftTo?: string
  draft?: { id: string; fresh: boolean; kept: Attachment[] }
  sendAt?: Date
  design?: DesignPick
}

export function sentBody({ body, format, files, draft, suggestion }: SendRequest) {
  const kept = (suggestion?.attachments ?? draft?.kept ?? []).length
  return format === "markdown" ? body : withoutPictures(body, files.length + kept)
}

export function draftToSend({ files, savedFiles, articles, macro, sendAt, suggestion, signature, draft }: SendRequest) {
  if (files.length > 0 || savedFiles?.length || articles?.length || (macro && sendAt)) return undefined
  if (suggestion && signature !== false) return suggestion.id
  return draft?.fresh ? draft.id : undefined
}

type SendFailure = { error: unknown; designed: boolean }

const failures = new Map<string, SendFailure>()
const failureListeners = new Set<() => void>()

export function setFailure(id: string, failure?: SendFailure) {
  if (failure) failures.set(id, failure)
  else failures.delete(id)
  failureListeners.forEach((l) => l())
}

export function clearSendFailure(id: string) {
  if (failures.has(id)) setFailure(id)
}

export function useSendFailure(id: string) {
  return useSyncExternalStore(
    (l) => {
      failureListeners.add(l)
      return () => {
        failureListeners.delete(l)
      }
    },
    () => failures.get(id)
  )
}

export function restoreDraftOf(id: string, req: SendRequest) {
  const now = readDraft(id)
  writeDraft(id, {
    mode: "message",
    body: now.body || req.body,
    files: now.files.length ? now.files : req.files,
    savedFiles: now.savedFiles.length ? now.savedFiles : (req.savedFiles ?? []),
    articles: now.articles.length ? now.articles : (req.articles ?? []),
    macro: now.macro ?? req.macro,
    to: now.to === undefined ? req.toChosen : now.to,
    cc: now.cc ?? req.cc,
    bcc: now.bcc?.length ? now.bcc : req.bcc,
    design: now.design ?? req.design,
    from: now.from ?? req.fromAddress,
    taken: now.body ? now.taken : req.taken,
  })
  if (req.draft)
    adoptDraft(id, {
      id: req.draft.id,
      body: req.draft.fresh ? sentBody(req).trim() : "",
      markdown: req.format === "markdown",
      unsigned: req.signature === false,
      design: pickKey(req.design),
      from: req.draftFrom ?? "",
      to: req.draftTo ?? "",
      kept: req.draft.kept,
    })
  touchDraft(id)
}

const UNDO_MS = 6000

export type PendingReply = {
  key: string
  body: string
  markdown: boolean
  files: File[]
  savedFiles: SavedFile[]
  kept: Attachment[]
  close: boolean
  clientId: string
  messageId?: string
  draftId?: string
  sendAt?: Date
}

const pending = new Map<string, PendingReply[]>()
const pendingListeners = new Set<() => void>()
const NO_PENDING: PendingReply[] = []

function setPending(id: string, list: PendingReply[]) {
  if (list.length) pending.set(id, list)
  else pending.delete(id)
  pendingListeners.forEach((l) => l())
}

export function usePendingReplies(id: string) {
  return useSyncExternalStore(
    (l) => {
      pendingListeners.add(l)
      return () => {
        pendingListeners.delete(l)
      }
    },
    () => pending.get(id) ?? NO_PENDING
  )
}

const lines = new Map<string, Promise<unknown>>()

export function inLine(id: string, run: () => Promise<unknown>) {
  const next = (lines.get(id) ?? Promise.resolve()).catch(() => undefined).then(run)
  lines.set(id, next)
  return next
}

const outbox = new Map<string, ReturnType<typeof setTimeout>>()
const runners = new Map<string, () => void>()

export function hold(key: string, run: () => void) {
  runners.set(key, run)
  outbox.set(
    key,
    setTimeout(() => {
      outbox.delete(key)
      runners.delete(key)
      run()
    }, UNDO_MS)
  )
}

export function cancel(key: string) {
  const timer = outbox.get(key)
  if (timer === undefined) return false
  clearTimeout(timer)
  outbox.delete(key)
  runners.delete(key)
  return true
}

function flushOutbox() {
  for (const [key, run] of runners) {
    cancel(key)
    run()
  }
}

window.addEventListener("beforeunload", (e) => {
  if (outbox.size === 0) return
  flushOutbox()
  e.preventDefault()
})

export function dropPending(id: string, key: string) {
  const now = pending.get(id) ?? []
  if (now.some((p) => p.key === key))
    setPending(
      id,
      now.filter((p) => p.key !== key)
    )
}

export function addPending(id: string, entry: PendingReply) {
  setPending(id, [...(pending.get(id) ?? []), entry])
}
