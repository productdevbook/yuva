import { useLingui } from "@lingui/react/macro"
import { useEffect, useRef, useState } from "react"

import { toast } from "@/components/common/Toast"
import { pickKey, pickOf, useDesignBlocked } from "@/components/common/designChoice"
import { formatWhen } from "@/components/common/sendTime"
import {
  clearSendFailure,
  firstName,
  usePendingReplies,
  useSendFailure,
  type SendRequest,
} from "@/features/conversation/actions"
import { EMPTY, useFields, useKeptFields, type Fields } from "@/features/conversation/composer/fields"
import { fromError, useSender } from "@/features/conversation/composer/sender"
import { useCurrent } from "@/features/conversation/current"
import { useOwnAddress } from "@/features/conversation/ownAddress"
import {
  adoptDraft,
  isOwnDraft,
  savedDraftId,
  takeSavedDraft,
  useOwnDrafts,
  useReplyAutosave,
} from "@/features/conversation/ownDraft"
import { useDraftActions, useParticipants } from "@/features/conversation/queries"
import { copiedOnReply, leftOut } from "@/features/conversation/recipients"
import { useMySignatures } from "@/features/settings/signature/queries"
import type { Message } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useTypingSender } from "@/lib/typing"

export function useReply({
  emailTo,
  undeliverable,
  suggestion,
  latest,
}: {
  emailTo?: string
  undeliverable: boolean
  suggestion?: Message
  latest?: Message
}) {
  const { t, i18n } = useLingui()
  const { c, contact, actions } = useCurrent()
  const me = useSession().membership.member_id
  const [fields, set] = useFields(c.id)
  const [editing, setEditing] = useState<Message | null>(null)
  const [answered, setAnswered] = useState<Message>()
  const [mentioned, setMentioned] = useState<{ id: string; label: string }[]>([])
  const [noting, setNoting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [restored, setRestored] = useState(false)
  const [adopting, setAdopting] = useState<{ draft: Message; unsigned: boolean } | null>(null)
  const stash = useRef<Fields | null>(null)
  const sending = useRef(false)
  const typing = useTypingSender(c.id)
  const drafts = useDraftActions()
  const { mode, body, files, articles, macro, design, linked } = fields
  const note = mode === "note"
  const blocked = !note && undeliverable
  const mailing = !!emailTo && !actions.chat
  const designable = mailing && !note && !blocked

  const participants = useParticipants(c.id, !!emailTo)
  const people = participants.data?.items ?? []
  const isOwn = useOwnAddress()
  const usual = copiedOnReply(people)
  const cc = fields.cc ?? usual
  const unverified = leftOut(people, answered ?? latest, contact, isOwn, cc)
  const copyAll = (m?: Message) => {
    setAnswered(m)
    set({ cc: undefined })
    return leftOut(people, m ?? latest, contact, isOwn, usual).length > 0
  }

  const signatures = useMySignatures()
  const signature = signatures.data?.find((s) => s.inbox_id === c.inbox_id)?.html
  const signed = !note && !blocked && !!emailTo && !!signature
  const unsigned = signed && fields.unsigned

  const linkedDraft = suggestion && linked === suggestion.id ? suggestion : undefined
  const draftFrom = (editing ?? linkedDraft ?? adopting?.draft)?.draft_from_address ?? ""
  const sender = useSender(c, emailTo, fields.from, draftFrom)

  const activeDesign = designable ? design : undefined
  const designBlocked = useDesignBlocked(c.id, activeDesign)
  const plain = files.length === 0 && articles.length === 0 && !macro
  const autosaves = designable && plain && !editing && !linkedDraft && !sender.blocked
  const autosave = useReplyAutosave(c.id, autosaves, body, unsigned, activeDesign, sender.kept)
  const failure = useSendFailure(c.id)
  const fromFailure =
    sender.offered && !note && !blocked ? (fromError(failure?.error) ?? fromError(autosave.error)) : undefined

  useKeptFields(c.id, fields, !!editing)

  const own = useOwnDrafts(c.id, mailing)
  const queued = usePendingReplies(c.id)
  if (!restored && own.data && !own.isFetching && signatures.data) {
    setRestored(true)
    const mine = own.data.items
      .map((i) => i.draft)
      .find((d) => isOwnDraft(d, me) && !d.scheduled_at && !d.send_error && !queued.some((p) => p.messageId === d.id))
    if (mine && !savedDraftId(c.id) && !body.trim()) {
      const bare = !!signature && !mine.signature_html
      set({ body: mine.body, design: pickOf(mine), unsigned: bare })
      setAdopting({ draft: mine, unsigned: bare })
    }
  }
  useEffect(() => {
    if (!adopting) return
    const { draft, unsigned: bare } = adopting
    adoptDraft(c.id, draft.id, draft.body, bare, pickKey(pickOf(draft)), draft.draft_from_address ?? "")
  }, [adopting, c.id])

  const stopTyping = typing.stop
  useEffect(() => {
    if (note) stopTyping()
  }, [note, stopTyping])

  const hasContent = body.trim() !== "" || !plain
  const refused = blocked || designBlocked || sender.blocked
  const notified = mentioned.filter((x) => body.includes(`@${x.label}`))
  const names = new Intl.ListFormat(i18n.locale, { type: "conjunction" }).format(
    notified.map((x) => firstName(x.label))
  )

  const edit = (m: Message) => {
    if (!editing) stash.current = fields
    setEditing(m)
    set({ ...EMPTY, mode: "message", from: m.draft_from_address ?? null, body: m.body, design: pickOf(m) })
  }
  const leaveEdit = () => {
    if (stash.current) set(stash.current)
    stash.current = null
    setEditing(null)
  }
  const saveEdit = (at?: Date) => {
    if (!editing || !body.trim() || drafts.save.isPending || drafts.reschedule.isPending || refused) return
    setError(null)
    const changed = !!sender.domain && sender.chosen !== (editing.draft_from_address ?? "")
    drafts.save
      .mutateAsync({
        m: editing,
        body,
        design: activeDesign ?? null,
        from: changed ? sender.chosen || null : undefined,
      })
      .then((saved) => (at ? drafts.reschedule.mutateAsync({ m: saved, at }) : saved))
      .then((saved) => {
        leaveEdit()
        const when = saved.scheduled_at ? formatWhen(saved.scheduled_at, i18n.locale) : ""
        toast(saved.scheduled_at ? t`Scheduled for ${when}` : t`Draft saved`)
      })
      .catch(setError)
  }

  const send = async (close: boolean, sendAt?: Date) => {
    if (!hasContent || note || refused || sending.current) return
    if (editing) {
      saveEdit()
      return
    }
    sending.current = true
    typing.stop()
    clearSendFailure(c.id)
    let draft: SendRequest["draft"]
    if (mailing) {
      let fresh = autosaves
      if (fresh) await autosave.flush().catch(() => (fresh = false))
      const id = takeSavedDraft(c.id)
      if (id) draft = { id, fresh }
    }
    actions
      .send({
        body,
        files,
        close: close && !sendAt,
        suggestion: linkedDraft,
        articles,
        macro,
        signature: unsigned ? false : undefined,
        fromAddress: sender.address,
        draftFrom: sender.kept,
        draft,
        sendAt,
        design: activeDesign,
        ...(emailTo ? { cc: fields.cc, bcc: fields.bcc.length ? fields.bcc : undefined } : {}),
      })
      ?.catch(() =>
        set((f) => ({
          body: f.body || body,
          files: f.files.length ? f.files : files,
          articles: f.articles.length ? f.articles : articles,
          macro: f.macro ?? macro,
          design: f.design ?? activeDesign,
          from: f.from ?? fields.from,
          linked: f.linked ?? linked,
        }))
      )
    set(EMPTY)
    setError(null)
    sending.current = false
  }

  const addNote = () => {
    if (!hasContent || noting) return
    setNoting(true)
    setError(null)
    set({ body: "", files: [] })
    actions
      .note(
        body,
        files,
        notified.map((x) => x.id)
      )
      .then(() => {
        set({ mode: "message" })
        setMentioned([])
        if (notified.length) toast(t`${names} will be notified`)
      })
      .catch((e: unknown) => {
        set((f) => ({ body: f.body || body, files: f.files.length ? f.files : files }))
        setError(e)
      })
      .finally(() => setNoting(false))
  }

  const adopt = (m: Message) => {
    if (body.trim()) {
      set((f) => ({ body: `${f.body.trimEnd()}\n\n${m.body}` }))
      drafts.discard.mutate(m)
    } else {
      adoptDraft(c.id, m.id, m.body, false, pickKey(pickOf(m)), m.draft_from_address ?? "")
      set({ from: m.draft_from_address ?? null, body: m.body, design: pickOf(m) })
    }
  }

  return {
    fields,
    set,
    note,
    blocked,
    mailing,
    designable,
    design: activeDesign,
    everyone: usual.every((a) => cc.includes(a)),
    cc,
    unverified,
    copyAll,
    signature: signed && !activeDesign ? signature : undefined,
    sender,
    fromFailure,
    changeFrom: (from: string) => {
      clearSendFailure(c.id)
      set({ from })
    },
    pickFrom: (address: string) => {
      clearSendFailure(c.id)
      sender.pick(address)
    },
    saveState: !editing && !note && body.trim() !== "" ? autosave.state : ("idle" as const),
    error: error ?? (fromFailure ? undefined : failure?.error),
    errorDesigned: !error && !fromFailure && failure?.designed,
    typing,
    notified: notified.length > 0 ? names : "",
    mention: (id: string, label: string) =>
      setMentioned((all) => (all.some((x) => x.id === id) ? all : [...all, { id, label }])),
    ready: hasContent && !refused,
    canNote: hasContent && !noting,
    canSaveEdit: !!body.trim() && !drafts.save.isPending && !refused,
    editing,
    edit,
    leaveEdit,
    saveEdit,
    send,
    addNote,
    adopt,
    discard: (m: Message) => {
      if (linked === m.id) set({ linked: null })
      drafts.discard.mutate(m, { onSuccess: () => toast(t`Suggestion discarded`), onError: setError })
    },
  }
}

export type Reply = ReturnType<typeof useReply>
