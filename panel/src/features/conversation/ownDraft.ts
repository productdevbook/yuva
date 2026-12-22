import { useQuery } from "@tanstack/react-query"
import { useCallback, useEffect, useRef, useState } from "react"

import { isLost } from "@/features/conversation/ai/source"
import { designFields, designPatch, pickKey, pickOf, type DesignPick } from "@/features/conversation/design"
import { useDraftKey } from "@/features/conversation/drafts"
import { useLatest } from "@/hooks/use-latest"
import { api, unwrap, type Attachment, type Message } from "@/lib/api"
import { keys } from "@/lib/keys"
import { memberStore, track } from "@/lib/memberData"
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

type Draft = { body: string; markdown: boolean; design: string; from: string; to: string; source: string }
type Saved = Draft & { id: string; unsigned: boolean; kept: Attachment[] }

const same = (a: Draft, b: Draft) =>
  a.body === b.body &&
  a.markdown === b.markdown &&
  a.design === b.design &&
  a.from === b.from &&
  a.to === b.to &&
  a.source === b.source

const NO_FILES: Attachment[] = []

type Slot = { rec?: Saved }

const slots = new Map<string, Slot>()
const leaving = new Set<Slot>()

function slotOf(key: string) {
  const slot = slots.get(key) ?? {}
  slots.set(key, slot)
  return slot
}

export function savedDraftId(key: string) {
  return slots.get(key)?.rec?.id
}

export function isLeavingDraft(id: string) {
  return [...leaving].some((slot) => slot.rec?.id === id)
}

export function savedDraftFiles(key: string) {
  return slots.get(key)?.rec?.kept ?? NO_FILES
}

export function takeSavedDraft(key: string) {
  const id = savedDraftId(key)
  slots.delete(key)
  return id
}

const remove = (id: string) => unwrap(api.DELETE("/v1/messages/{messageId}", { params: { path: { messageId: id } } }))

export function discardSavedDraft(key: string) {
  const id = takeSavedDraft(key)
  return id ? remove(id) : undefined
}

export function draftOf(m: Message): Omit<Saved, "unsigned"> {
  return {
    id: m.id,
    body: m.body.trim(),
    markdown: m.format === "markdown",
    design: pickKey(pickOf(m)),
    from: m.draft_from_address ?? "",
    to: m.draft_to_address ?? "",
    source: m.ai_draft_id ?? "",
    kept: m.attachments,
  }
}

export function adoptDraft(key: string, draft: Saved) {
  const slot = slotOf(key)
  const now = slot.rec
  const wins = !now || now.id === draft.id || draft.kept.length > 0
  if (wins) slot.rec = draft
  const loser = wins ? now : draft
  if (loser && loser.id !== slot.rec?.id) void remove(loser.id).catch(() => undefined)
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

function fireWaiting(key: string) {
  const w = waiting.get(key)
  if (!w) return
  clearTimeout(w.timer)
  w.fire()
}

memberStore({
  flush: () => {
    const waits = waiting.size > 0
    for (const key of waiting.keys()) fireWaiting(key)
    return waits
  },
  clear: () => {
    waiting.forEach((w) => clearTimeout(w.timer))
    waiting.clear()
    slots.clear()
    leaving.clear()
  },
})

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
    source,
    onLost,
  }: {
    body: string
    markdown: boolean
    unsigned: boolean
    design?: DesignPick
    from: string
    to: string
    source: string
    onLost: (error: unknown, source: string) => void
  }
) {
  const [state, setState] = useState<SaveState>("idle")
  const [error, setError] = useState<unknown>(null)
  const [saves, setSaves] = useState(0)
  const key = useDraftKey(conversationId)
  const designId = pickKey(design)
  const latest = useLatest({ body, markdown, unsigned, conversationId, key, design, from, to, source })
  const allowed = useLatest(enabled)
  const lost = useLatest(onLost)
  const chain = useRef<Promise<unknown>>(Promise.resolve())

  const run = useCallback(
    async (text = latest.current, slot = slotOf(text.key)) => {
      const { unsigned: noSig, conversationId: id, design: pick, markdown, from, to, source } = text
      const now: Draft = { body: text.body.trim(), markdown, design: pickKey(pick), from, to, source }
      const format = now.markdown ? "markdown" : "text"
      const rec = slot.rec
      if (now.body === "" && !rec?.kept.length) {
        if (!rec) return
        slot.rec = undefined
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
              ...(rec.source === now.source ? {} : { ai_draft_id: now.source || null }),
            },
          })
        )
        slot.rec = { ...rec, ...now }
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
            ai_draft_id: now.source || undefined,
            ...designFields(pick),
          },
        })
      )
      slot.rec = { ...now, id: created.id, unsigned: noSig, kept: [] }
      if (rec) await api.DELETE("/v1/messages/{messageId}", { params: { path: { messageId: rec.id } } })
    },
    [latest]
  )

  const store = useCallback(async () => {
    if (!allowed.current) return
    const text = latest.current
    try {
      await run(text)
    } catch (error) {
      if (!text.source || !isLost(error)) throw error
      lost.current(error, text.source)
      await run({ ...text, source: "" })
    }
  }, [run, latest, allowed, lost])

  const save = useCallback(
    (work: () => Promise<void>) => {
      setState("saving")
      const next = chain.current
        .catch(() => undefined)
        .then(work)
        .then(
          () => {
            setError(null)
            setSaves((n) => n + 1)
            setState(savedDraftId(latest.current.key) ? "saved" : "idle")
          },
          (e: unknown) => {
            setError(e)
            setState("failed")
            throw e
          }
        )
      chain.current = next
      return track(next)
    },
    [latest]
  )

  useEffect(() => {
    if (!enabled) {
      waiting.delete(key)
      return
    }
    const rec = slots.get(key)?.rec
    if (body.trim() === "" && !rec) return
    const now = { body: body.trim(), markdown, design: designId, from, to, source }
    if (rec && (rec.unsigned === unsigned || rec.kept.length > 0) && same(rec, now)) return
    const fire = () => {
      waiting.delete(key)
      void save(store).catch(() => undefined)
    }
    const timer = setTimeout(fire, AUTOSAVE_MS)
    waiting.set(key, { timer, fire })
    return () => clearTimeout(timer)
  }, [key, enabled, body, markdown, unsigned, designId, from, to, source, save, store, saves])

  useEffect(() => () => fireWaiting(key), [key])

  const submit = useCallback(
    async (store: boolean) => {
      const text = latest.current
      const w = waiting.get(text.key)
      if (w) clearTimeout(w.timer)
      waiting.delete(text.key)
      const slot = slotOf(text.key)
      slots.delete(text.key)
      leaving.add(slot)
      let failure: { error: unknown } | undefined
      if (store)
        await save(() => run(text, slot)).catch((error: unknown) => {
          failure = { error }
        })
      else await chain.current.catch(() => undefined)
      leaving.delete(slot)
      return { id: slot.rec?.id, source: slot.rec?.source ?? "", failure }
    },
    [save, run, latest]
  )

  const rec = slots.get(key)?.rec
  const stored = !!rec && (rec.unsigned === unsigned || rec.kept.length > 0)
  const current = stored && same(rec, { body: body.trim(), markdown, design: designId, from, to, source })
  const behind = !current && (state === "saved" || state === "idle")
  return { state: behind ? ("waiting" as const) : state, error, submit }
}
