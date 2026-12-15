import { useMemo, useState } from "react"

import type { Mail } from "@/features/compose/post"
import { useMailDraft } from "@/features/compose/useMailDraft"
import { pickOf, useDesignBlocked } from "@/features/conversation/design"
import type { Attachment, DraftItem } from "@/lib/api"
import { mailProblem, storedFile } from "@/lib/mailBody"
import { writesMailbox } from "@/lib/mailbox"
import { catchAllDomain, fromProblem, useOwnSenders } from "@/lib/senders"
import { useChannelMap, useInboxes } from "@/lib/workspace"

type Fields = Omit<Mail, "channelId" | "from" | "catchAll" | "markdown">

const NO_FILES: Attachment[] = []

function useMailInboxes() {
  const inboxes = useInboxes().data
  const channels = useChannelMap()
  return useMemo(() => {
    const mailing = new Set([...channels.values()].filter((c) => c.kind === "email").map((c) => c.inbox_id))
    const usable = (inboxes ?? []).filter((i) => mailing.has(i.id) && writesMailbox(i))
    return [...usable.filter((i) => i.purpose === "mail"), ...usable.filter((i) => i.purpose !== "mail")]
  }, [inboxes, channels])
}

function useMailSender(inboxId: string, typed: string | null, picked: string) {
  const channels = useChannelMap()
  const own = [...channels.values()].filter((c) => c.kind === "email" && c.inbox_id === inboxId)
  const sending = own.filter((c) => c.email?.smtp)
  const channel = sending.find((c) => !catchAllDomain(c)) ?? sending[0]
  const domain = catchAllDomain(channel)
  const senders = useOwnSenders(channel && domain ? [channel.id] : own.map((c) => c.id))
  const addresses = senders.map((a) => a.address.toLowerCase())
  const channelFrom = channel?.email?.from_address?.toLowerCase() ?? ""
  const from = domain ? (typed ?? "").trim().toLowerCase() : ""
  const problem = domain ? fromProblem(from, domain, addresses) : undefined
  const missing = !!domain && !from && !channelFrom
  const sender = domain ? undefined : senders.find((a) => a.address === picked)
  return {
    channel: channel ?? own[0],
    channelId: sender && own.find((c) => sender.usable_channel_ids.includes(c.id))?.id,
    domain,
    senders,
    from,
    channelFrom,
    options: [...new Set([...addresses, channelFrom].filter(Boolean))],
    problem,
    missing,
    ok: !problem && !missing,
    address: domain ? from || undefined : sender?.address,
    offered: !!domain || senders.length > 0,
  }
}

export function useMail(boxes: string[] | undefined, draft?: DraftItem) {
  const inboxes = useMailInboxes()
  const recipients = draft?.draft.recipients
  const [typedFrom, setTypedFrom] = useState<string | null>(draft?.draft.draft_from_address ?? null)
  const [pickedFrom, setPickedFrom] = useState("")
  const [fields, setFields] = useState<Fields>(() => ({
    inboxId: draft?.conversation.inbox_id ?? "",
    to: recipients?.to ?? (draft?.conversation.contact.email ? [draft.conversation.contact.email] : []),
    cc: recipients?.cc ?? [],
    bcc: recipients?.bcc ?? [],
    subject: draft?.conversation.subject ?? "",
    body: draft?.draft.body ?? "",
    files: [],
    unsigned: false,
    design: draft && pickOf(draft.draft),
  }))
  const inboxId = fields.inboxId || ((inboxes.find((i) => boxes?.includes(i.id)) ?? inboxes[0])?.id ?? "")
  const sender = useMailSender(inboxId, typedFrom, pickedFrom)
  const { to, cc, bcc, subject, body, files, design } = fields
  const formats = !design
  const asStored = !!draft && draft.draft.format !== "markdown" && draft.draft.body.trim() === body.trim()
  const mail: Mail = {
    ...fields,
    markdown: formats && !asStored,
    inboxId,
    channelId: sender.channelId,
    from: sender.from,
    catchAll: !!sender.domain,
  }
  const kept = draft?.draft.attachments ?? NO_FILES
  const problem = mailProblem(body, [...kept.map(storedFile), ...files], mail.markdown)
  const crowded = !!design && (to.length > 1 || cc.length > 0)
  const complete =
    !!inboxId && to.length > 0 && !!subject.trim() && (!!body.trim() || files.length > 0 || kept.length > 0)
  const saveable = complete && sender.ok && !crowded && !problem
  const stored = useMailDraft(mail, saveable, draft)
  const blocked = useDesignBlocked(stored.conversationId, design)
  return {
    inboxes,
    mail,
    set: (change: Partial<Fields> | ((f: Fields) => Partial<Fields>)) =>
      setFields((f) => ({ ...f, ...(typeof change === "function" ? change(f) : change) })),
    formats,
    problem,
    sender,
    typedFrom,
    setTypedFrom,
    pickedFrom,
    setPickedFrom,
    kept,
    crowded,
    saveable,
    sendable: saveable && !blocked,
    written: to.length + cc.length + bcc.length + files.length > 0 || !!subject.trim() || !!body.trim(),
    stored,
  }
}

export type MailState = ReturnType<typeof useMail>
