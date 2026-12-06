import { useLingui } from "@lingui/react/macro"
import { useQueryClient } from "@tanstack/react-query"
import { useSyncExternalStore } from "react"

import { toast } from "@/components/common"
import { formatWhen } from "@/components/common/sendTime"
import { useErrorText } from "@/components/common/text"
import type { HelpPick } from "@/features/conversation/composer/ArticlePicker"
import { useIsChat, useIsLive } from "@/features/conversation/liveness"
import { macroAssigns, macroSetsStatus, macroThen, type MacroPick } from "@/features/conversation/macros"
import { designFields, designPatch, pickKey, type DesignPick } from "@/components/common/designChoice"
import { readDraft, touchDraft, writeDraft } from "@/features/conversation/drafts"
import { adoptDraft } from "@/features/conversation/ownDraft"
import { patchConversation, postMessage } from "@/features/conversation/queries"
import { api, unwrap, type Conversation, type ConversationUpdate, type Member, type Message } from "@/lib/api"
import { keys } from "@/lib/keys"
import { applyEvent } from "@/lib/live"
import { useSession } from "@/lib/session"
import { newId } from "@/lib/utils"
import { memberName, useInboxes, useLiveContext } from "@/lib/workspace"

type SendFailure = { error: unknown; designed: boolean }

const failures = new Map<string, SendFailure>()
const failureListeners = new Set<() => void>()

function setFailure(id: string, failure?: SendFailure) {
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

function restoreDraftOf(id: string, req: SendRequest) {
  const now = readDraft(id)
  writeDraft(id, {
    mode: "message",
    body: now.body || req.body,
    files: now.files.length ? now.files : req.files,
    articles: now.articles.length ? now.articles : (req.articles ?? []),
    macro: now.macro ?? req.macro,
    cc: now.cc ?? req.cc,
    bcc: now.bcc?.length ? now.bcc : req.bcc,
    design: now.design ?? req.design,
    from: now.from ?? req.fromAddress,
    suggestionId: now.suggestionId ?? req.suggestion?.id,
  })
  if (req.draft)
    adoptDraft(id, req.draft.id, req.body, req.signature === false, pickKey(req.design), req.draftFrom ?? "")
  touchDraft(id)
}

const UNDO_MS = 6000

export type PendingReply = {
  key: string
  body: string
  files: File[]
  close: boolean
  clientId: string
  messageId?: string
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

function inLine(id: string, run: () => Promise<unknown>) {
  const next = (lines.get(id) ?? Promise.resolve()).catch(() => undefined).then(run)
  lines.set(id, next)
  return next
}

const outbox = new Map<string, ReturnType<typeof setTimeout>>()
const runners = new Map<string, () => void>()

function hold(key: string, run: () => void) {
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

function cancel(key: string) {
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

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || name
}

function revertOf(c: Conversation): ConversationUpdate {
  if (c.status === "snoozed" && c.snooze_until && new Date(c.snooze_until) > new Date()) {
    return { status: "snoozed", snooze_until: c.snooze_until }
  }
  return { status: c.status }
}

export type SendRequest = {
  body: string
  files: File[]
  close: boolean
  suggestion?: Message
  articles?: HelpPick[]
  macro?: MacroPick
  cc?: string[]
  bcc?: string[]
  signature?: boolean
  fromAddress?: string
  draftFrom?: string
  draft?: { id: string; fresh: boolean }
  sendAt?: Date
  design?: DesignPick
}

export function useConversationActions(c: Conversation, contactName: string, onDone?: () => void) {
  const { t, i18n } = useLingui()
  const qc = useQueryClient()
  const ctx = useLiveContext()
  const errorText = useErrorText()
  const { membership } = useSession()
  const first = firstName(contactName)
  const chat = useIsChat(c)
  const live = useIsLive(c)
  const inboxes = useInboxes().data
  const personal = !!inboxes?.find((i) => i.id === c.inbox_id)?.owner_member_id

  const apply = (data: Conversation) => applyEvent(qc, ctx, { type: "conversation.updated", data })
  const patch = (body: ConversationUpdate) => patchConversation(c.id, body).then(apply)
  const failed = (err: unknown) => {
    const reason = errorText(err)
    toast(t`The conversation with ${first} was not changed. ${reason}`)
  }
  const finish = (body: ConversationUpdate, done: string, then?: () => void) =>
    patch(body).then(() => {
      then?.()
      toast(done, () => patch(revertOf(c)).catch(failed))
    }, failed)

  const addMessage = (m: Message) => applyEvent(qc, ctx, { type: "message.created", data: m })

  const deliver = async (
    {
      body,
      files,
      suggestion,
      articles = [],
      macro,
      close,
      cc,
      bcc,
      signature,
      fromAddress,
      draft,
      sendAt,
      design,
    }: SendRequest,
    clientId = newId(),
    onSent?: () => void,
    change?: ConversationUpdate
  ): Promise<Message> => {
    const send_at = sendAt?.toISOString()
    const plain = files.length === 0 && articles.length === 0 && !(macro && send_at)
    const then = macro || change ? { ...(macro ? macroThen(c, macro, close) : {}), ...change } : undefined
    const sending = {
      cc,
      bcc,
      from_address: fromAddress,
      // oxlint-disable-next-line unicorn/no-thenable -- the API names this field `then`
      ...(send_at ? { send_at } : { macro_id: macro?.macro.id, then }),
    }
    let sent: Message
    let carried = !send_at
    if (suggestion && plain) {
      const path = { params: { path: { messageId: suggestion.id } } }
      if (body.trim() !== suggestion.body.trim() || design)
        await unwrap(
          api.PATCH("/v1/messages/{messageId}", {
            ...path,
            body: { ...(suggestion.html ? { body, html: null } : { body }), ...(design ? designPatch(design) : {}) },
          })
        )
      sent = await unwrap(api.POST("/v1/messages/{messageId}/send", { ...path, body: sending }))
    } else if (draft?.fresh && plain) {
      sent = await unwrap(
        api.POST("/v1/messages/{messageId}/send", { params: { path: { messageId: draft.id } }, body: sending })
      )
    } else {
      sent = await postMessage(c.id, {
        kind: "message",
        body: body.trim() || undefined,
        client_id: clientId,
        files,
        article_ids: articles.length ? articles.map((a) => a.id) : undefined,
        macro_id: macro?.macro.id,
        cc,
        bcc,
        signature,
        from_address: fromAddress,
        send_at,
        ...designFields(design),
        // oxlint-disable-next-line unicorn/no-thenable -- the API names this field `then`
        then,
      })
      carried = true
    }
    if (sent.draft) {
      applyEvent(qc, ctx, { type: "draft.updated", data: sent })
      applyEvent(qc, ctx, { type: "draft.created", data: sent })
    } else addMessage(sent)
    onSent?.()
    if (change && !carried) patch(change).catch(failed)
    if (macro || (change && carried)) {
      void qc.invalidateQueries({ queryKey: keys.conversation(ctx.ws, c.id) })
      void qc.invalidateQueries({ queryKey: keys.conversationLists(ctx.ws) })
    }
    const leftover = [suggestion?.id, draft?.id].filter((id): id is string => !!id && id !== sent.id)
    for (const id of leftover)
      await api.DELETE("/v1/messages/{messageId}", { params: { path: { messageId: id } } }).catch(() => undefined)
    return sent
  }
  const take = (req: SendRequest): ConversationUpdate =>
    c.assignee_id || personal || macroAssigns(req.macro) ? {} : { assignee_id: membership.member_id }
  const answered = (req: SendRequest): ConversationUpdate | undefined => {
    const status = !macroSetsStatus(req.macro) && c.status !== "pending" ? { status: "pending" as const } : {}
    const change = { ...take(req), ...status }
    return Object.keys(change).length > 0 ? change : undefined
  }
  const notSent = (req: SendRequest, err: unknown) => {
    setFailure(c.id, { error: err, designed: !!req.design })
    restoreDraftOf(c.id, req)
    toast(t`Your reply to ${first} was not sent. ${errorText(err, !!req.design)}`)
  }

  return {
    chat,
    live,
    close: () =>
      finish({ status: "closed" }, c.kind === "feedback" ? t`Feedback resolved` : t`Conversation closed`, onDone),
    reopen: () => finish({ status: "open" }, t`Conversation reopened`),
    snooze: (at: Date, when: string) =>
      finish({ status: "snoozed", snooze_until: at.toISOString() }, t`${first} comes back ${when}`, onDone),
    untilReply: () => finish({ status: "pending" }, t`${first} comes back after writing again`, onDone),
    hand: (member: Member, note: string) => {
      const name = firstName(memberName(member))
      const noted = note.trim()
        ? postMessage(c.id, { kind: "note", body: note.trim(), client_id: newId(), files: [] }).then(addMessage)
        : Promise.resolve()
      noted
        .then(() => patch({ assignee_id: member.id }))
        .then(
          () => toast(t`Handed to ${name}`, () => patch({ assignee_id: c.assignee_id ?? null }).catch(failed)),
          failed
        )
    },
    claim: () =>
      patch({ assignee_id: membership.member_id }).then(
        () => toast(t`It is yours now`, () => patch({ assignee_id: c.assignee_id ?? null }).catch(failed)),
        failed
      ),
    note: (body: string, files: File[], mentions: string[] = []) =>
      postMessage(c.id, {
        kind: "note",
        body: body.trim() || undefined,
        client_id: newId(),
        files,
        mentions: mentions.length ? mentions : undefined,
      }).then(addMessage),
    send: (req: SendRequest): Promise<void> | undefined => {
      const { close } = req
      writeDraft(c.id, { body: "", mode: "message", files: [], articles: [] })
      const settled = !!req.macro && (close || macroSetsStatus(req.macro))
      if (live && !close) {
        return inLine(c.id, () => deliver(req, undefined, undefined, answered(req)))
          .then(() => undefined)
          .catch((err) => {
            setFailure(c.id, { error: err, designed: !!req.design })
            toast(t`Your reply to ${first} was not sent. ${errorText(err, !!req.design)}`)
            throw err
          })
      }
      if (live) {
        inLine(c.id, () => deliver(req)).then(
          () =>
            (req.macro ? Promise.resolve() : patch({ ...take(req), status: "closed" })).then(() => {
              onDone?.()
              toast(c.kind === "feedback" ? t`Sent to ${first} and resolved` : t`Sent to ${first} and closed`, () =>
                patch(revertOf(c)).catch(failed)
              )
            }, failed),
          (err) => notSent(req, err)
        )
        return undefined
      }
      onDone?.()
      const key = `${c.id}:${newId()}`
      const scheduled = !!req.sendAt
      const status: ConversationUpdate["status"] = close ? "closed" : "pending"
      const clientId = newId()
      const plain = req.files.length === 0 && !req.articles?.length && !req.macro
      const entry: PendingReply = {
        key,
        body: req.body,
        files: req.files,
        close,
        clientId,
        messageId: plain ? (req.suggestion?.id ?? (req.draft?.fresh ? req.draft.id : undefined)) : undefined,
        sendAt: req.sendAt,
      }
      const drop = () => {
        if (pending.get(c.id)?.some((p) => p.key === key))
          setPending(
            c.id,
            (pending.get(c.id) ?? []).filter((p) => p.key !== key)
          )
      }
      let delivered: Promise<Message | undefined> = Promise.resolve(undefined)
      setPending(c.id, [...(pending.get(c.id) ?? []), entry])
      hold(key, () => {
        delivered = deliver(req, clientId, drop).then(
          (sent) => {
            const change = { ...take(req), ...(!settled && c.status !== status ? { status } : {}) }
            if (!scheduled && Object.keys(change).length > 0) patch(change).catch(failed)
            return sent
          },
          (err) => {
            drop()
            notSent(req, err)
            return undefined
          }
        )
      })
      const undo = () => {
        if (cancel(key)) {
          drop()
          restoreDraftOf(c.id, req)
        } else if (scheduled) {
          void delivered.then((sent) => {
            if (!sent) return
            unwrap(api.DELETE("/v1/messages/{messageId}/schedule", { params: { path: { messageId: sent.id } } })).then(
              (draft) => {
                applyEvent(qc, ctx, { type: "draft.updated", data: draft })
                restoreDraftOf(c.id, { ...req, draft: { id: draft.id, fresh: true }, sendAt: undefined })
              },
              failed
            )
          })
        } else {
          patch({ ...revertOf(c), ...(c.assignee_id || personal ? {} : { assignee_id: null }) }).catch(failed)
        }
      }
      if (req.sendAt) {
        const when = formatWhen(req.sendAt, i18n.locale)
        toast(t`Scheduled for ${when}`, undo)
      } else
        toast(
          close
            ? c.kind === "feedback"
              ? t`Sent to ${first} and resolved`
              : t`Sent to ${first} and closed`
            : t`Sent to ${first}`,
          undo
        )
      return undefined
    },
  }
}

export type ConversationActions = ReturnType<typeof useConversationActions>
