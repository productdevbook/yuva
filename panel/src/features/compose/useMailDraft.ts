import { useCallback, useEffect, useRef, useState } from "react"

import { mailText, postMail, type Mail } from "@/features/compose/post"
import { designPatch, pickKey, pickOf } from "@/features/conversation/design"
import { useLatest } from "@/hooks/use-latest"
import { api, unwrap, type DraftItem } from "@/lib/api"

const AUTOSAVE_MS = 1500

type Saved = { id: string; conversationId: string; structure: string; fields: string; from: string }

const structureOf = (m: Mail) =>
  JSON.stringify([m.inboxId, m.unsigned, m.files.map((f) => `${f.name}:${f.size}:${f.lastModified}`)])

const fieldsOf = (m: Mail) =>
  JSON.stringify([m.to, m.cc, m.bcc, m.subject.trim(), m.body.trim(), m.markdown, pickKey(m.design), m.from])

function savedOf({ draft, conversation }: DraftItem): Saved {
  const from = draft.draft_from_address ?? ""
  const mail: Mail = {
    inboxId: conversation.inbox_id,
    from,
    catchAll: false,
    to: draft.recipients?.to ?? [],
    cc: draft.recipients?.cc ?? [],
    bcc: draft.recipients?.bcc ?? [],
    subject: conversation.subject,
    body: draft.body,
    markdown: draft.format === "markdown",
    files: [],
    unsigned: false,
    design: pickOf(draft),
  }
  return {
    id: draft.id,
    conversationId: conversation.id,
    structure: structureOf(mail),
    fields: fieldsOf(mail),
    from,
  }
}

export function useMailDraft(mail: Mail, saveable: boolean, draft?: DraftItem) {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">(draft ? "saved" : "idle")
  const [conversationId, setConversationId] = useState(draft?.conversation.id)
  const [error, setError] = useState<unknown>(null)
  const saved = useRef<Saved | null>(draft ? savedOf(draft) : null)
  const kept = useRef(draft?.draft.attachments.length ?? 0)
  const chain = useRef<Promise<unknown>>(Promise.resolve())
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latest = useLatest({ mail, saveable })
  const structure = structureOf(mail)
  const fields = fieldsOf(mail)

  const run = useCallback(async () => {
    const { mail: now, saveable: ok } = latest.current
    if (!ok) return
    const before = saved.current
    const next = { structure: structureOf(now), fields: fieldsOf(now), from: now.from }
    if (before?.structure === next.structure) {
      if (before.fields === next.fields) return
      await unwrap(
        api.PATCH("/v1/messages/{messageId}", {
          params: { path: { messageId: before.id } },
          body: {
            body: mailText(now, now.files.length + kept.current),
            format: now.markdown ? "markdown" : "text",
            to: now.to,
            cc: now.cc,
            bcc: now.bcc,
            subject: now.subject.trim(),
            ...(now.catchAll && now.from !== before.from ? { from_address: now.from || null } : {}),
            ...designPatch(now.design),
          },
        })
      )
      saved.current = { ...before, ...next }
      return
    }
    const made = await postMail(now)
    saved.current = { id: made.message.id, conversationId: made.conversation.id, ...next }
    setConversationId(made.conversation.id)
    if (before) await api.DELETE("/v1/messages/{messageId}", { params: { path: { messageId: before.id } } })
  }, [latest])

  const save = useCallback(async () => {
    clearTimeout(timer.current)
    setState("saving")
    const next = chain.current.catch(() => undefined).then(run)
    chain.current = next
    try {
      await next
      setState(saved.current ? "saved" : "idle")
      setError(null)
    } catch (e) {
      setState("failed")
      setError(e)
      throw e
    }
    return saved.current
  }, [run])

  useEffect(() => {
    const now = saved.current
    if (!saveable || (now?.structure === structure && now.fields === fields)) return
    timer.current = setTimeout(() => void save().catch(() => undefined), AUTOSAVE_MS)
    return () => clearTimeout(timer.current)
  }, [saveable, structure, fields, save])

  return {
    state,
    conversationId,
    error,
    save,
    discard: async () => {
      clearTimeout(timer.current)
      await chain.current.catch(() => undefined)
      const now = saved.current
      if (now) await unwrap(api.DELETE("/v1/messages/{messageId}", { params: { path: { messageId: now.id } } }))
      saved.current = null
    },
  }
}
