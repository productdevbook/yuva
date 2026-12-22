import { useLingui } from "@lingui/react/macro"
import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"

import { toast } from "@/lib/toast"
import { pickOf, useDesignBlocked } from "@/features/conversation/design"
import { formatWhen } from "@/lib/format"
import {
  clearSendFailure,
  failSend,
  prepare,
  restoreDraftOf,
  setFailure,
  usePendingReplies,
  useSendFailure,
  type SendRequest,
} from "@/features/conversation/outbox"
import { EMPTY, useFields, useKeptFields, withDraft, type Fields } from "@/features/conversation/composer/fields"
import { savedMailFile } from "@/features/conversation/composer/files"
import { fromError, useSender } from "@/features/conversation/composer/sender"
import { useMentions } from "@/features/conversation/composer/useMentions"
import { readDraft, useDraftKey, writeDraft } from "@/features/conversation/drafts"
import { aiDraftOf, isLost, isUsed, replyFrom, sourceOf, storedSource } from "@/features/conversation/ai/source"
import { runOf } from "@/features/conversation/ai/runs"
import { asOwn, goneDrafts, joined, withoutDrafts } from "@/features/conversation/ai/taken"
import { useCurrent } from "@/features/conversation/current"
import { useOwnAddress } from "@/features/conversation/ownAddress"
import {
  adoptDraft,
  discardSavedDraft,
  draftOf,
  isLeavingDraft,
  isOwnDraft,
  savedDraftFiles,
  savedDraftId,
  useOwnDrafts,
  useReplyAutosave,
} from "@/features/conversation/ownDraft"
import { useDraftActions, useParticipants } from "@/features/conversation/queries"
import { addressesOf, copiedOnReply, leftOut } from "@/features/conversation/recipients"
import { useMySignatures } from "@/features/settings/queries"
import { ApiError, type Message } from "@/lib/api"
import { keys } from "@/lib/keys"
import { mailProblem, storedFile, withoutPictures } from "@/lib/mailBody"
import { useSession } from "@/lib/session"
import { useTypingSender } from "@/lib/typing"

export function useReply({
  emailTo,
  undeliverable,
  suggestion,
  items,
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
  items?: Message[]
  latest?: Message
}) {
  const { t, i18n } = useLingui()
  const { c, contact, channel, actions, ai } = useCurrent()
  const qc = useQueryClient()
  const { workspaceId: ws, membership } = useSession()
  const me = membership.member_id
  const place = useDraftKey(c.id)
  const [fields, set] = useFields(place)
  const [editing, setEditing] = useState<Message | null>(null)
  const [answered, setAnswered] = useState<Message>()
  const [mentioned, setMentioned] = useState<{ id: string; label: string }[]>([])
  const [noting, setNoting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [restored, setRestored] = useState(false)
  const [left] = useState(() => readDraft(place))
  const leftId = left.savedId
  const [adopting, setAdopting] = useState<{ draft: Message; unsigned: boolean; typed?: boolean } | null>(null)
  const stash = useRef<Fields | null>(null)
  const submitted = useRef<Fields | null>(null)
  const typing = useTypingSender(c.id)
  const drafts = useDraftActions()
  const { mode, body, files, savedFiles, articles, macro, design, taken, source } = fields
  const run = source?.ai && !source.run ? runOf(ai.runs, source.id)?.id : undefined
  if (run) set((f) => (f.source?.id === source?.id ? { source: { ...f.source!, run } } : {}))
  const gone = goneDrafts(taken, editing || !body.trim() ? undefined : items)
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
  const storedFiles = savedDraftFiles(place)
  const linkedDraft = suggestion && source?.id === suggestion.id ? suggestion : undefined
  const sharedDraft = source?.ai ? undefined : linkedDraft
  const draftFrom = (editing ?? linkedDraft ?? adopting?.draft)?.draft_from_address ?? ""
  const sender = useSender(c, mailing, fields.from, draftFrom)

  const kept = (editing ?? sharedDraft)?.attachments ?? storedFiles
  const signed = mailed && !blocked && !!signature && kept.length === 0
  const unsigned = signed && fields.unsigned
  const formats = mailed && !activeDesign
  const untouched = !!linkedDraft && linkedDraft.format !== "markdown" && linkedDraft.body.trim() === body.trim()
  const markdown = formats && !untouched
  const attached = [...kept.map(storedFile), ...files, ...savedFiles.map(savedMailFile)]
  const problem = mailed ? mailProblem(body, attached, markdown) : undefined
  const designBlocked = useDesignBlocked(c.id, activeDesign)
  const bare = files.length === 0 && savedFiles.length === 0 && articles.length === 0
  const plain = bare && !macro
  const storable = plain || (kept.length > 0 && bare)
  const foreignFiles = !!sharedDraft?.attachments.length
  const unread = !!leftId && !restored && !savedDraftId(place)
  const autosaves =
    mailed && !blocked && !!to && storable && !problem && !editing && !foreignFiles && !unread && !sender.blocked
  const lasting = gone.length > 0 ? withoutDrafts(body, taken, gone).body : body
  const autosave = useReplyAutosave(c.id, autosaves, {
    body: markdown ? lasting : withoutPictures(lasting, attached.length),
    markdown,
    unsigned,
    design: activeDesign,
    from: sender.kept,
    to: elsewhere,
    source: gone.some((x) => x.id === source?.id) ? "" : (aiDraftOf(source) ?? ""),
    onLost: (lost, id) => {
      if (source?.id !== id) return
      setFailure(place, { error: lost, designed: false, source })
      set((f) => (f.source?.id === id ? asOwn(f) : {}))
    },
  })
  const failure = useSendFailure(c.id)
  const failed = error ?? failure?.error
  const goneFile = failed instanceof ApiError && failed.code === "saved_file_gone" ? failed.field : undefined
  useEffect(() => {
    if (!goneFile) return
    void qc.invalidateQueries({ queryKey: keys.cannedReplies(ws) })
    void qc.invalidateQueries({ queryKey: keys.macros(ws) })
  }, [goneFile, qc, ws])
  const fromFailure =
    sender.offered && !note && !blocked ? (fromError(failure?.error) ?? fromError(autosave.error)) : undefined

  const stored = autosaves && (autosave.state === "saved" || autosave.state === "idle")
  const asLeft = !restored && !!left.stored && !note && body === left.body
  useKeptFields(place, fields, {
    paused: !!editing,
    reloads: !stored || taken.some((x) => x.ranges.length > 0),
    stored: stored || asLeft,
    gone,
    savedId: savedDraftId(place) ?? (restored ? undefined : leftId),
  })

  const own = useOwnDrafts(c.id, mailing)
  const queued = usePendingReplies(c.id)
  if (!restored && items && own.data && !own.isFetching && signatures.data) {
    setRestored(true)
    const typed = !!body.trim()
    const mine = own.data.items
      .map((i) => i.draft)
      .filter(
        (d) =>
          isOwnDraft(d, me) &&
          !d.scheduled_at &&
          !d.send_error &&
          !isLeavingDraft(d.id) &&
          !queued.some((p) => p.messageId === d.id || p.draftId === d.id)
      )
      .find((d) => !typed || (!note && d.id === leftId))
    if (mine && !savedDraftId(place)) {
      const noSignature = !!signature && !mine.signature_html
      const theirs = { design: pickOf(mine), unsigned: noSignature, to: mine.draft_to_address ?? "" }
      if (typed && !asLeft)
        set((f) => ({ ...theirs, design: f.design ?? theirs.design, to: f.to === undefined ? theirs.to : f.to }))
      else
        set({
          ...theirs,
          body: mine.body,
          source: storedSource(mine),
        })
      setAdopting({ draft: mine, unsigned: noSignature, typed: typed && !asLeft })
    } else if (asLeft && !savedDraftId(place)) set(EMPTY)
  }
  useEffect(() => {
    if (!adopting) return
    const { draft, unsigned: bare, typed } = adopting
    adoptDraft(place, { ...draftOf(draft), unsigned: bare })
    if (draft.attachments.length > 0 && !typed) set({ body: draft.body })
  }, [adopting, place, set])

  const stopTyping = typing.stop
  useEffect(() => {
    if (note) stopTyping()
  }, [note, stopTyping])

  const hasContent = body.trim() !== "" || !plain || kept.length > 0
  const refused = gone.length > 0 || blocked || nobody || !!problem || designBlocked || sender.blocked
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

  const deliver = async (req: SendRequest) => {
    if (mailing) {
      const { id, source: storedFrom, failure } = await autosave.submit(autosaves)
      if (id) req.draft = { id, fresh: autosaves && !failure, kept: storedFiles, source: storedFrom }
      if (failure && (kept.length > 0 || isLost(failure.error))) {
        restoreDraftOf(place, failSend(place, req, failure.error))
        return
      }
    }
    void actions.send(req)?.then((back) => {
      if (!back) return
      set((f) => ({
        ...joined(back, f),
        files: f.files.length ? f.files : files,
        savedFiles: f.savedFiles.length ? f.savedFiles : savedFiles,
        articles: f.articles.length ? f.articles : articles,
        macro: f.macro ?? macro,
        design: f.design ?? activeDesign,
        from: f.from ?? fields.from,
        to: f.to === undefined ? fields.to : f.to,
      }))
    })
  }

  const send = (close: boolean, sendAt?: Date) => {
    if (!hasContent || note || refused || submitted.current === fields) return
    if (editing) {
      saveEdit()
      return
    }
    submitted.current = fields
    typing.stop()
    clearSendFailure(place)
    void prepare(
      deliver({
        body,
        files,
        savedFiles,
        close: close && !sendAt,
        suggestion: sharedDraft,
        taken,
        source,
        articles,
        macro,
        signature: unsigned ? false : undefined,
        fromAddress: sender.address,
        draftFrom: sender.kept,
        draftTo: elsewhere,
        format: mailed ? (markdown ? "markdown" : "text") : undefined,
        to: elsewhere || (mailed && fields.to === "" ? contactAddress : "") || undefined,
        toChosen: fields.to,
        sendAt,
        design: activeDesign,
        ...(mailing ? { cc: fields.cc, bcc: fields.bcc.length ? fields.bcc : undefined } : {}),
      })
    )
    writeDraft(place, { body: "", mode: "message", files: [], savedFiles: [], articles: [] })
    setAdopting(null)
    set(EMPTY)
    setError(null)
  }

  const addNote = () => {
    if (!hasContent || noting || gone.length > 0) return
    setNoting(true)
    setError(null)
    set({ body: "", files: [], savedFiles: [], taken: [] })
    actions
      .note(withoutPictures(body, files.length), files, notified.ids, savedFiles)
      .then(() => {
        set({ mode: "message" })
        setMentioned([])
        if (notified.notice) toast(notified.notice)
      })
      .catch((e: unknown) => {
        set((f) => ({
          body: f.body || body,
          files: f.files.length ? f.files : files,
          savedFiles: f.savedFiles.length ? f.savedFiles : savedFiles,
          taken: f.body ? f.taken : taken,
          source: f.body ? f.source : source,
        }))
        setError(e)
      })
      .finally(() => setNoting(false))
  }

  const adopt = (m: Message) => {
    if (body.trim()) {
      set((f) => ({ body: `${f.body.trimEnd()}\n\n${m.body}`, source: f.source ?? storedSource(m) }))
      drafts.discard.mutate(m)
    } else {
      adoptDraft(place, { ...draftOf(m), unsigned: false })
      set({
        from: m.draft_from_address ?? null,
        to: m.draft_to_address ?? "",
        body: m.body,
        design: pickOf(m),
        source: storedSource(m),
      })
    }
  }

  const accept = (m: Message) => {
    const next = withDraft(body, taken, m)
    set({
      mode: "message",
      body: next.body,
      taken: next.taken,
      source: sourceOf(m),
      ...(next.own ? {} : { to: m.draft_to_address }),
    })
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
      clearSendFailure(place)
      set({ to: address?.toLowerCase() === contactAddress.toLowerCase() ? "" : address })
    },
    gone,
    goneTo: gone.length > 0 ? replyFrom(source, items, ai.runs) : undefined,
    usedBy: isUsed(failed) ? replyFrom(failure?.source, items, ai.runs) : undefined,
    settleGone: (keep: boolean) =>
      set((f) => ({
        ...(keep
          ? { taken: f.taken.filter((x) => !gone.some((g) => g.id === x.id)) }
          : withoutDrafts(f.body, f.taken, gone)),
        source: gone.some((g) => g.id === f.source?.id) ? undefined : f.source,
      })),
    kept,
    discardStored:
      storedFiles.length > 0 && !editing && !sharedDraft
        ? () => {
            void discardSavedDraft(place)?.catch(setError)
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
      clearSendFailure(place)
      set({ from })
    },
    pickFrom: (address: string) => {
      clearSendFailure(place)
      sender.pick(address)
    },
    saveState: autosaves && gone.length === 0 && body.trim() !== "" ? autosave.state : ("idle" as const),
    goneFile,
    removeSavedFile: (id: string) => {
      set((f) => ({ savedFiles: f.savedFiles.filter((x) => x.id !== id) }))
      if (id !== goneFile) return
      setError(null)
      clearSendFailure(place)
    },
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
    accept,
    discard: (m: Message) => {
      set((f) => ({
        taken: f.taken.filter((x) => x.id !== m.id),
        source: f.source?.id === m.id ? undefined : f.source,
      }))
      drafts.discard.mutate(m, { onSuccess: () => toast(t`Suggestion discarded`), onError: setError })
    },
  }
}

export type Reply = ReturnType<typeof useReply>
