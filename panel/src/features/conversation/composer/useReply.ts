import { useLingui } from "@lingui/react/macro"
import { useEffect, useRef, useState } from "react"

import { toast } from "@/lib/toast"
import { pickOf, useDesignBlocked } from "@/features/conversation/design"
import { formatWhen } from "@/lib/format"
import { clearSendFailure, usePendingReplies, useSendFailure, type SendRequest } from "@/features/conversation/outbox"
import { EMPTY, useFields, useKeptFields, type Fields } from "@/features/conversation/composer/fields"
import { fromError, useSender } from "@/features/conversation/composer/sender"
import { useMentions } from "@/features/conversation/composer/useMentions"
import { useCurrent } from "@/features/conversation/current"
import { useOwnAddress } from "@/features/conversation/ownAddress"
import {
  adoptDraft,
  discardSavedDraft,
  draftOf,
  isOwnDraft,
  savedDraftFiles,
  savedDraftId,
  takeSavedDraft,
  useOwnDrafts,
  useReplyAutosave,
} from "@/features/conversation/ownDraft"
import { useDraftActions, useParticipants } from "@/features/conversation/queries"
import { addressesOf, copiedOnReply, leftOut } from "@/features/conversation/recipients"
import { useMySignatures } from "@/features/settings/queries"
import type { Message } from "@/lib/api"
import { mailProblem, storedFile, withoutPictures } from "@/lib/mailBody"
import { useSession } from "@/lib/session"
import { useTypingSender } from "@/lib/typing"

export function useReply({
  emailTo,
  undeliverable,
  suggestion,
  latest,
  lastMail,
  letters,
  whole,
}: {
  emailTo?: string
  undeliverable: boolean
  lastMail?: Message
  letters: Message[]
  whole: boolean
  suggestion?: Message
  latest?: Message
}) {
  const { t, i18n } = useLingui()
  const { c, contact, channel, actions } = useCurrent()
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
  const mailing = channel?.kind === "email" && !actions.chat
  const mailed = mailing && !note
  const contactAddress = emailTo ?? ""
  const away = fields.to === null || (!!fields.to && fields.to !== contactAddress)
  const designable = mailed && !undeliverable && !away && !!emailTo
  const activeDesign = designable ? design : undefined

  const participants = useParticipants(c.id, mailing)
  const people = participants.data?.items ?? []
  const isOwn = useOwnAddress()
  const usual = copiedOnReply(people)
  const cc = fields.cc ?? usual
  const unverified = leftOut(people, answered ?? latest, contact, isOwn, cc)

  const asking = answered?.direction === "in" ? answered : lastMail
  const replyTo = asking?.email?.reply_to?.toLowerCase()
  const asked = replyTo && replyTo !== contactAddress.toLowerCase() ? replyTo : undefined
  const trusted =
    asking?.email?.dmarc === "pass" &&
    !!contact?.emails.some((a) => a.toLowerCase() === asking.email?.from.toLowerCase())
  const preselected = trusted && !activeDesign ? asked : undefined
  const editedMail = editing?.recipients
  const to = editedMail
    ? (editedMail.to[0] ?? "")
    : fields.to === undefined
      ? (preselected ?? contactAddress)
      : fields.to || (fields.to === "" ? contactAddress : "")
  const elsewhere = to && to !== contactAddress ? to : ""
  const known = new Set([...(contact?.emails ?? []), ...letters.flatMap(addressesOf)].map((a) => a.toLowerCase()))
  const newcomer = mailed && whole && !editedMail && letters.length > 0 && !known.has(to.toLowerCase()) ? to : ""
  const blocked = mailed && undeliverable && to === contactAddress
  const nobody = mailed && !to && (!!contact || fields.to === null)

  const copyAll = (m?: Message) => {
    setAnswered(m)
    set({ cc: undefined })
    return leftOut(people, m ?? latest, contact, isOwn, usual).length > 0
  }

  const signatures = useMySignatures()
  const signature = signatures.data?.find((s) => s.inbox_id === c.inbox_id)?.html
  const storedFiles = savedDraftFiles(c.id)
  const linkedDraft = suggestion && linked === suggestion.id ? suggestion : undefined
  const draftFrom = (editing ?? linkedDraft ?? adopting?.draft)?.draft_from_address ?? ""
  const sender = useSender(c, mailing, fields.from, draftFrom)

  const kept = (editing ?? linkedDraft)?.attachments ?? storedFiles
  const signed = mailed && !blocked && !!signature && kept.length === 0
  const unsigned = signed && fields.unsigned
  const formats = mailed && !activeDesign
  const untouched = !!linkedDraft && linkedDraft.format !== "markdown" && linkedDraft.body.trim() === body.trim()
  const markdown = formats && !untouched
  const attached = [...kept.map(storedFile), ...files]
  const problem = mailed ? mailProblem(body, attached, markdown) : undefined
  const designBlocked = useDesignBlocked(c.id, activeDesign)
  const plain = files.length === 0 && articles.length === 0 && !macro
  const storable = plain || (kept.length > 0 && files.length === 0 && articles.length === 0)
  const autosaves = mailed && !blocked && !!to && storable && !problem && !editing && !linkedDraft && !sender.blocked
  const autosave = useReplyAutosave(c.id, autosaves, {
    body: markdown ? body : withoutPictures(body, attached.length),
    markdown,
    unsigned,
    design: activeDesign,
    from: sender.kept,
    to: elsewhere,
  })
  const failure = useSendFailure(c.id)
  const fromFailure =
    sender.offered && !note && !blocked ? (fromError(failure?.error) ?? fromError(autosave.error)) : undefined

  useKeptFields(c.id, fields, !!editing, note || !mailing)

  const own = useOwnDrafts(c.id, mailing)
  const queued = usePendingReplies(c.id)
  if (!restored && own.data && !own.isFetching && signatures.data) {
    setRestored(true)
    const mine = own.data.items
      .map((i) => i.draft)
      .find((d) => isOwnDraft(d, me) && !d.scheduled_at && !d.send_error && !queued.some((p) => p.messageId === d.id))
    if (mine && !savedDraftId(c.id) && !body.trim()) {
      const bare = !!signature && !mine.signature_html
      set({ body: mine.body, design: pickOf(mine), unsigned: bare, to: mine.draft_to_address ?? "" })
      setAdopting({ draft: mine, unsigned: bare })
    }
  }
  useEffect(() => {
    if (!adopting) return
    const { draft, unsigned: bare } = adopting
    adoptDraft(c.id, { ...draftOf(draft), unsigned: bare })
    if (draft.attachments.length > 0) set({ body: draft.body })
  }, [adopting, c.id, set])

  const stopTyping = typing.stop
  useEffect(() => {
    if (note) stopTyping()
  }, [note, stopTyping])

  const hasContent = body.trim() !== "" || !plain || kept.length > 0
  const refused = blocked || nobody || !!problem || designBlocked || sender.blocked
  const notified = useMentions(body, mentioned, note)

  const edit = (m: Message) => {
    if (!editing) stash.current = fields
    setEditing(m)
    set({
      ...EMPTY,
      mode: "message",
      from: m.draft_from_address ?? null,
      to: m.draft_to_address ?? "",
      body: m.body,
      design: pickOf(m),
    })
  }
  const leaveEdit = () => {
    if (stash.current) set(stash.current)
    stash.current = null
    setEditing(null)
  }
  const saveEdit = (at?: Date) => {
    if (!editing || !(body.trim() || kept.length) || drafts.save.isPending || drafts.reschedule.isPending || refused)
      return
    setError(null)
    const changed = !!sender.domain && sender.chosen !== (editing.draft_from_address ?? "")
    drafts.save
      .mutateAsync({
        m: editing,
        body: markdown ? body : withoutPictures(body, kept.length),
        format: markdown ? "markdown" : "text",
        design: activeDesign ?? null,
        to: editedMail || elsewhere === (editing.draft_to_address ?? "") ? undefined : elsewhere,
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
      if (fresh) {
        const flushed = await autosave.flush().then(
          () => undefined,
          (e: unknown) => ({ error: e })
        )
        if (flushed && kept.length > 0) {
          setError(flushed.error)
          sending.current = false
          return
        }
        fresh = !flushed
      }
      const id = takeSavedDraft(c.id)
      if (id) draft = { id, fresh, kept: storedFiles }
      setAdopting(null)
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
        draftTo: elsewhere,
        format: mailed ? (markdown ? "markdown" : "text") : undefined,
        to: elsewhere || (mailed && fields.to === "" ? contactAddress : "") || undefined,
        toChosen: fields.to,
        draft,
        sendAt,
        design: activeDesign,
        ...(mailing ? { cc: fields.cc, bcc: fields.bcc.length ? fields.bcc : undefined } : {}),
      })
      ?.catch(() =>
        set((f) => ({
          body: f.body || body,
          files: f.files.length ? f.files : files,
          articles: f.articles.length ? f.articles : articles,
          macro: f.macro ?? macro,
          design: f.design ?? activeDesign,
          from: f.from ?? fields.from,
          to: f.to === undefined ? fields.to : f.to,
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
      .note(withoutPictures(body, files.length), files, notified.ids)
      .then(() => {
        set({ mode: "message" })
        setMentioned([])
        if (notified.notice) toast(notified.notice)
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
      adoptDraft(c.id, { ...draftOf(m), unsigned: false })
      set({ from: m.draft_from_address ?? null, to: m.draft_to_address ?? "", body: m.body, design: pickOf(m) })
    }
  }

  return {
    fields,
    set,
    note,
    blocked,
    mailing,
    mailed,
    designable,
    to,
    toFixed: !!editedMail,
    contactAddress,
    asked: editing || activeDesign ? undefined : asked,
    trusted,
    nobody,
    newcomer,
    pickTo: (address: string | null) => {
      clearSendFailure(c.id)
      set({ to: address?.toLowerCase() === contactAddress.toLowerCase() ? "" : address })
    },
    kept,
    discardStored:
      storedFiles.length > 0 && !editing && !linkedDraft
        ? () => {
            void discardSavedDraft(c.id)?.catch(setError)
            setAdopting(null)
            set(EMPTY)
          }
        : undefined,
    formats,
    markdown,
    problem,
    design: activeDesign,
    everyone: usual.every((a) => cc.includes(a)),
    cc: cc.filter((a) => a.toLowerCase() !== to.toLowerCase()),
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
    notified: notified.notice,
    mention: (id: string, label: string) =>
      setMentioned((all) => (all.some((x) => x.id === id) ? all : [...all, { id, label }])),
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
