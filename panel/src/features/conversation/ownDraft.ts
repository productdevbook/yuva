import { useQuery } from "@tanstack/react-query"
import { useCallback, useEffect, useRef, useState } from "react"

import { designFields, designPatch, pickKey, pickOf, type DesignPick } from "@/features/conversation/design"
import { useLatest } from "@/hooks/use-latest"
import { api, unwrap, type Attachment, type Message } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { newId } from "@/lib/utils"

const AUTOSAVE_MS = 1500

export function isOwnDraft(m: Message, memberId: string) {
  return (
    m.draft && m.kind === "message" && m.author.type === "member" && m.author.member_id === memberId && !m.author.via
  )
}

export function isShownDraft(m: Message, memberId: string) {
  return isOwnDraft(m, memberId) && (!!m.scheduled_at || !!m.send_error)
}

type Draft = { body: string; markdown: boolean; design: string; from: string; to: string }
type Saved = Draft & { id: string; unsigned: boolean; kept: Attachment[] }

const same = (a: Draft, b: Draft) =>
  a.body === b.body && a.markdown === b.markdown && a.design === b.design && a.from === b.from && a.to === b.to

const NO_FILES: Attachment[] = []

const saved = new Map<string, Saved>()

export function savedDraftId(conversationId: string) {
  return saved.get(conversationId)?.id
}

export function savedDraftFiles(conversationId: string) {
  return saved.get(conversationId)?.kept ?? NO_FILES
}

export function takeSavedDraft(conversationId: string) {
  const rec = saved.get(conversationId)
  saved.delete(conversationId)
  return rec?.id
}

export function discardSavedDraft(conversationId: string) {
  const id = takeSavedDraft(conversationId)
  return id ? unwrap(api.DELETE("/v1/messages/{messageId}", { params: { path: { messageId: id } } })) : undefined
}

export function draftOf(m: Message): Omit<Saved, "unsigned"> {
  return {
    id: m.id,
    body: m.body.trim(),
    markdown: m.format === "markdown",
    design: pickKey(pickOf(m)),
    from: m.draft_from_address ?? "",
    to: m.draft_to_address ?? "",
    kept: m.attachments,
  }
}

export function adoptDraft(conversationId: string, draft: Saved) {
  const { id } = draft
  const now = saved.get(conversationId)
  if (now && now.id !== id) {
    void api.DELETE("/v1/messages/{messageId}", { params: { path: { messageId: id } } }).catch(() => undefined)
    return
  }
  saved.set(conversationId, draft)
}

export function useOwnDrafts(conversationId: string, enabled: boolean) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.draftLists(ws), "conversation", conversationId] as const,
    queryFn: () =>
      unwrap(api.GET("/v1/drafts", { params: { query: { conversation_id: conversationId, mine: true, limit: 50 } } })),
    enabled,
  })
}

type SaveState = "idle" | "saving" | "saved" | "failed"

const waiting = new Map<string, { timer: ReturnType<typeof setTimeout>; fire: () => void }>()

export function useReplyAutosave(
  conversationId: string,
  enabled: boolean,
  {
    body,
    markdown,
    unsigned,
    design,
    from,
    to,
  }: { body: string; markdown: boolean; unsigned: boolean; design?: DesignPick; from: string; to: string }
) {
  const [state, setState] = useState<SaveState>("idle")
  const [error, setError] = useState<unknown>(null)
  const [saves, setSaves] = useState(0)
  const designId = pickKey(design)
  const latest = useLatest({ body, markdown, unsigned, conversationId, design, from, to })
  const allowed = useLatest(enabled)
  const chain = useRef<Promise<unknown>>(Promise.resolve())

  const run = useCallback(async () => {
    const { unsigned: noSig, conversationId: id, design: pick, ...rest } = latest.current
    const now: Draft = { ...rest, body: rest.body.trim(), design: pickKey(pick) }
    const format = now.markdown ? "markdown" : "text"
    const rec = saved.get(id)
    if (now.body === "" && !rec?.kept.length) {
      if (!rec) return
      saved.delete(id)
      await api.DELETE("/v1/messages/{messageId}", { params: { path: { messageId: rec.id } } })
      return
    }
    if (rec && (rec.unsigned === noSig || rec.kept.length > 0)) {
      if (same(rec, now)) return
      await unwrap(
        api.PATCH("/v1/messages/{messageId}", {
          params: { path: { messageId: rec.id } },
          body: {
            body: now.body,
            format,
            ...(rec.design === now.design ? {} : designPatch(pick)),
            ...(rec.from === now.from ? {} : { from_address: now.from || null }),
            ...(rec.to === now.to ? {} : { to: now.to ? [now.to] : [] }),
          },
        })
      )
      saved.set(id, { ...rec, ...now })
      return
    }
    const created = await unwrap(
      api.POST("/v1/conversations/{conversationId}/messages", {
        params: { path: { conversationId: id } },
        body: {
          kind: "message",
          body: now.body,
          format,
          draft: true,
          client_id: newId(),
          signature: noSig ? false : undefined,
          from_address: now.from || undefined,
          to: now.to ? [now.to] : undefined,
          ...designFields(pick),
        },
      })
    )
    saved.set(id, { ...now, id: created.id, unsigned: noSig, kept: [] })
    if (rec) await api.DELETE("/v1/messages/{messageId}", { params: { path: { messageId: rec.id } } })
  }, [latest])

  const save = useCallback(
    (allowed: () => boolean = () => true) => {
      setState("saving")
      const next = chain.current
        .catch(() => undefined)
        .then(() => (allowed() ? run() : undefined))
        .then(
          () => {
            setError(null)
            setSaves((n) => n + 1)
            setState(saved.has(latest.current.conversationId) ? "saved" : "idle")
          },
          (e: unknown) => {
            setError(e)
            setState("failed")
            throw e
          }
        )
      chain.current = next
      return next
    },
    [run, latest]
  )

  useEffect(() => {
    if (!enabled) {
      waiting.delete(conversationId)
      return
    }
    const rec = saved.get(conversationId)
    if (body.trim() === "" && !rec) return
    const now = { body: body.trim(), markdown, design: designId, from, to }
    if (rec && (rec.unsigned === unsigned || rec.kept.length > 0) && same(rec, now)) return
    const fire = () => {
      waiting.delete(conversationId)
      void save(() => allowed.current).catch(() => undefined)
    }
    const timer = setTimeout(fire, AUTOSAVE_MS)
    waiting.set(conversationId, { timer, fire })
    return () => clearTimeout(timer)
  }, [conversationId, enabled, body, markdown, unsigned, designId, from, to, save, allowed, saves])

  useEffect(
    () => () => {
      const w = waiting.get(conversationId)
      if (!w) return
      clearTimeout(w.timer)
      w.fire()
    },
    [conversationId]
  )

  const flush = useCallback(async () => {
    const id = latest.current.conversationId
    const w = waiting.get(id)
    if (w) {
      clearTimeout(w.timer)
      waiting.delete(id)
    }
    await save()
    return saved.get(id)?.id
  }, [save, latest])

  const rec = saved.get(conversationId)
  const stored = !!rec && (rec.unsigned === unsigned || rec.kept.length > 0)
  const current = stored && same(rec, { body: body.trim(), markdown, design: designId, from, to })
  const behind = !current && (state === "saved" || state === "idle")
  return { state: behind ? ("waiting" as const) : state, error, flush }
}
