import { useSyncExternalStore } from "react"

import { isLost, type Source } from "@/features/conversation/ai/source"
import { asOwn, joined, type Taken } from "@/features/conversation/ai/taken"
import type { HelpPick } from "@/features/conversation/composer/fields"
import { pickKey, type DesignPick } from "@/features/conversation/design"
import { readDraft, touchDraft, useDraftKey, writeDraft } from "@/features/conversation/drafts"
import type { MacroPick } from "@/features/conversation/macros"
import { adoptDraft } from "@/features/conversation/ownDraft"
import type { Attachment, Message, MessageFormat, SavedFile } from "@/lib/api"
import { withoutPictures } from "@/lib/mailBody"
import { memberStore, track } from "@/lib/memberData"

export type SendRequest = {
  body: string
  files: File[]
  savedFiles?: SavedFile[]
  close: boolean
  suggestion?: Message
  taken?: Taken[]
  source?: Source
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
  draft?: { id: string; fresh: boolean; kept: Attachment[]; source: string }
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

type SendFailure = { error: unknown; designed: boolean; source?: Source }

const failures = new Map<string, SendFailure>()
const failureListeners = new Set<() => void>()

export function setFailure(key: string, failure?: SendFailure) {
  if (failure) failures.set(key, failure)
  else failures.delete(key)
  failureListeners.forEach((l) => l())
}

export function clearSendFailure(key: string) {
  if (failures.has(key)) setFailure(key)
}

export function useSendFailure(conversationId: string) {
  const key = useDraftKey(conversationId)
  return useSyncExternalStore(
    (l) => {
      failureListeners.add(l)
      return () => {
        failureListeners.delete(l)
      }
    },
    () => failures.get(key)
  )
}

export function failSend(key: string, req: SendRequest, error: unknown): SendRequest {
  setFailure(key, { error, designed: !!req.design, source: req.source })
  return isLost(error) ? asOwn(req) : req
}

export function restoreDraftOf(key: string, req: SendRequest) {
  const now = readDraft(key)
  writeDraft(key, {
    mode: now.body.trim() ? now.mode : "message",
    ...joined(req, now),
    files: now.files.length ? now.files : req.files,
    savedFiles: now.savedFiles.length ? now.savedFiles : (req.savedFiles ?? []),
    articles: now.articles.length ? now.articles : (req.articles ?? []),
    macro: now.macro ?? req.macro,
    to: now.to === undefined ? req.toChosen : now.to,
    cc: now.cc ?? req.cc,
    bcc: now.bcc?.length ? now.bcc : req.bcc,
    design: now.design ?? req.design,
    from: now.from ?? req.fromAddress,
  })
  if (req.draft)
    adoptDraft(key, {
      id: req.draft.id,
      body: req.draft.fresh ? sentBody(req).trim() : "",
      markdown: req.format === "markdown",
      unsigned: req.signature === false,
      design: pickKey(req.design),
      from: req.draftFrom ?? "",
      to: req.draftTo ?? "",
      source: req.draft.source,
      kept: req.draft.kept,
    })
  touchDraft(key)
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

function setPending(key: string, list: PendingReply[]) {
  if (list.length) pending.set(key, list)
  else pending.delete(key)
  pendingListeners.forEach((l) => l())
}

export function usePendingReplies(conversationId: string) {
  const key = useDraftKey(conversationId)
  return useSyncExternalStore(
    (l) => {
      pendingListeners.add(l)
      return () => {
        pendingListeners.delete(l)
      }
    },
    () => pending.get(key) ?? NO_PENDING
  )
}

const lines = new Map<string, Promise<unknown>>()

export function inLine(key: string, run: () => Promise<unknown>) {
  const next = (lines.get(key) ?? Promise.resolve()).catch(() => undefined).then(run)
  lines.set(key, next)
  return track(next)
}

const outbox = new Map<string, ReturnType<typeof setTimeout>>()
type Runner = (leaving: boolean) => Promise<unknown>

const runners = new Map<string, Runner>()

export function hold(key: string, run: Runner) {
  runners.set(key, run)
  outbox.set(
    key,
    setTimeout(() => {
      outbox.delete(key)
      runners.delete(key)
      void track(run(false))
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

function flushOutbox(leaving = false) {
  const waits = runners.size > 0
  for (const [key, run] of runners) {
    cancel(key)
    void track(run(leaving))
  }
  return waits
}

const preparing = new Set<Promise<void>>()

export function prepare(send: Promise<void>) {
  preparing.add(send)
  return track(send.finally(() => preparing.delete(send)))
}

memberStore({
  flush: () => flushOutbox(),
  clear: () => {
    outbox.forEach((timer) => clearTimeout(timer))
    for (const kept of [outbox, runners, lines, pending, failures]) kept.clear()
  },
})

window.addEventListener("beforeunload", (e) => {
  if (outbox.size === 0 && preparing.size === 0) return
  flushOutbox(true)
  e.preventDefault()
})

export function dropPending(key: string, entry: string) {
  const now = pending.get(key) ?? []
  if (now.some((p) => p.key === entry))
    setPending(
      key,
      now.filter((p) => p.key !== entry)
    )
}

export function addPending(key: string, entry: PendingReply) {
  setPending(key, [...(pending.get(key) ?? []), entry])
}
