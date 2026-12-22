import { useLingui } from "@lingui/react/macro"
import { useQueryClient } from "@tanstack/react-query"

import { toast } from "@/lib/toast"
import { formatWhen } from "@/lib/format"
import { useErrorText } from "@/lib/errors"
import {
  addPending,
  cancel,
  draftToSend,
  dropPending,
  failSend,
  hold,
  inLine,
  restoreDraftOf,
  sentBody,
  type PendingReply,
  type SendRequest,
} from "@/features/conversation/outbox"
import { aiDraftOf } from "@/features/conversation/ai/source"
import { useIsChat, useIsLive } from "@/features/conversation/liveness"
import { macroAssigns, macroSetsStatus, macroThen } from "@/features/conversation/macros"
import { designFields, designPatch } from "@/features/conversation/design"
import { useDraftKey } from "@/features/conversation/drafts"
import { patchConversation, revertOf } from "@/features/conversation/patch"
import { postMessage } from "@/features/conversation/queries"
import {
  api,
  unwrap,
  type Conversation,
  type ConversationUpdate,
  type Member,
  type Message,
  type SavedFile,
} from "@/lib/api"
import { keys } from "@/lib/keys"
import { firstName } from "@/features/conversation/firstName"
import { applyEvent } from "@/lib/live"
import { useSession } from "@/lib/session"
import { newId } from "@/lib/utils"
import { memberName, useInboxes, useLiveContext } from "@/lib/workspace"

export { firstName }

export function useConversationActions(
  c: Conversation,
  contactName: string,
  onDone?: () => void,
  onReturn?: () => void
) {
  const { t, i18n } = useLingui()
  const qc = useQueryClient()
  const ctx = useLiveContext()
  const errorText = useErrorText()
  const { membership } = useSession()
  const place = useDraftKey(c.id)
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
      toast(done, () => {
        if (then) onReturn?.()
        return patch(revertOf(c)).catch(failed)
      })
    }, failed)

  const addMessage = (m: Message) => applyEvent(qc, ctx, { type: "message.created", data: m })

  const deliver = async (
    req: SendRequest,
    clientId = newId(),
    onSent?: () => void,
    change?: ConversationUpdate,
    leaving = false
  ): Promise<Message> => {
    const {
      files,
      savedFiles = [],
      format,
      to,
      suggestion,
      source,
      articles = [],
      macro,
      close,
      cc,
      bcc,
      signature,
      fromAddress,
      draftFrom,
      draftTo,
      draft,
      sendAt,
      design,
    } = req
    const body = sentBody(req)
    const recipient = to ? [to] : undefined
    const send_at = sendAt?.toISOString()
    const outgoing = draftToSend(req)
    const then = macro || change ? { ...(macro ? macroThen(c, macro, close) : {}), ...change } : undefined
    const sending = {
      to: recipient,
      cc,
      bcc,
      from_address: fromAddress,
      // oxlint-disable-next-line unicorn/no-thenable -- the API names this field `then`
      ...(send_at ? { send_at } : { macro_id: macro?.macro.id, then }),
    }
    let sent: Message
    let carried = !send_at
    if (suggestion && outgoing === suggestion.id) {
      const path = { params: { path: { messageId: suggestion.id } } }
      if (body.trim() !== suggestion.body.trim() || design)
        await unwrap(
          api.PATCH("/v1/messages/{messageId}", {
            ...path,
            body: {
              ...(suggestion.html ? { body, html: null } : { body }),
              format,
              ...(design ? designPatch(design) : {}),
            },
          })
        )
      sent = await unwrap(api.POST("/v1/messages/{messageId}/send", { ...path, body: sending }))
    } else if (outgoing) {
      const path = { params: { path: { messageId: outgoing } } }
      // A closing page answers no request, so a send behind this save would never start.
      if (!leaving)
        await unwrap(
          api.PATCH("/v1/messages/{messageId}", {
            ...path,
            body: {
              body: body.trim(),
              format,
              from_address: draftFrom || null,
              to: draftTo ? [draftTo] : [],
              ai_draft_id: aiDraftOf(source) ?? null,
              ...designPatch(design),
            },
          })
        )
      sent = await unwrap(api.POST("/v1/messages/{messageId}/send", { ...path, body: sending }))
    } else {
      sent = await postMessage(c.id, {
        kind: "message",
        body: body.trim() || undefined,
        client_id: clientId,
        files,
        saved_file_ids: savedFiles.length ? savedFiles.map((f) => f.id) : undefined,
        article_ids: articles.length ? articles.map((a) => a.id) : undefined,
        macro_id: macro?.macro.id,
        format,
        to: recipient,
        cc,
        bcc,
        signature,
        from_address: fromAddress,
        send_at,
        ai_draft_id: aiDraftOf(source),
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
    restoreDraftOf(place, failSend(place, req, err))
    toast(t`Your reply to ${first} was not sent. ${errorText(err, !!req.design)}`)
  }

  return {
    chat,
    live,
    close: () =>
      finish(
        { status: "closed" },
        c.kind === "feedback" ? t`Feedback resolved` : t`The conversation with ${contactName} is done`,
        onDone
      ),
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
    note: (body: string, files: File[], mentions: string[] = [], savedFiles: SavedFile[] = []) =>
      postMessage(c.id, {
        kind: "note",
        body: body.trim() || undefined,
        client_id: newId(),
        files,
        saved_file_ids: savedFiles.length ? savedFiles.map((f) => f.id) : undefined,
        mentions: mentions.length ? mentions : undefined,
      }).then(addMessage),
    send: (req: SendRequest): Promise<SendRequest | undefined> | undefined => {
      const { close } = req
      const settled = !!req.macro && (close || macroSetsStatus(req.macro))
      if (live && !close) {
        return inLine(place, () => deliver(req, undefined, undefined, answered(req)))
          .then(() => undefined)
          .catch((err) => {
            toast(t`Your reply to ${first} was not sent. ${errorText(err, !!req.design)}`)
            return failSend(place, req, err)
          })
      }
      if (live) {
        inLine(place, () => deliver(req)).then(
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
      if (close) onDone?.()
      const key = `${c.id}:${newId()}`
      const scheduled = !!req.sendAt
      const status: ConversationUpdate["status"] = close ? "closed" : "pending"
      const clientId = newId()
      const entry: PendingReply = {
        key,
        body: sentBody(req),
        markdown: req.format === "markdown",
        files: req.files,
        savedFiles: req.savedFiles ?? [],
        kept: req.suggestion?.attachments ?? req.draft?.kept ?? [],
        close,
        clientId,
        messageId: draftToSend(req),
        draftId: req.draft?.id,
        sendAt: req.sendAt,
      }
      const drop = () => dropPending(place, key)
      let delivered: Promise<Message | undefined> = Promise.resolve(undefined)
      addPending(place, entry)
      hold(key, (leaving) => {
        delivered = deliver(req, clientId, drop, undefined, leaving).then(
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
        return delivered
      })
      const undo = () => {
        if (cancel(key)) {
          drop()
          restoreDraftOf(place, req)
        } else if (scheduled) {
          void delivered.then((sent) => {
            if (!sent) return
            unwrap(api.DELETE("/v1/messages/{messageId}/schedule", { params: { path: { messageId: sent.id } } })).then(
              (draft) => {
                applyEvent(qc, ctx, { type: "draft.updated", data: draft })
                restoreDraftOf(place, {
                  ...req,
                  files: [],
                  savedFiles: [],
                  draft: { id: draft.id, fresh: true, kept: draft.attachments, source: draft.ai_draft_id ?? "" },
                  sendAt: undefined,
                })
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
