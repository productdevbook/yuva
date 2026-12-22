import { useCallback, useEffect, useState } from "react"

import type { DesignPick } from "@/features/conversation/design"
import { clearSendFailure } from "@/features/conversation/outbox"
import { readDraft, writeDraft } from "@/features/conversation/drafts"
import type { Source } from "@/features/conversation/ai/source"
import { followEdit, takenAt, withoutDrafts, type Taken } from "@/features/conversation/ai/taken"
import type { MacroPick } from "@/features/conversation/macros"
import type { SavedFile } from "@/lib/api"

export type HelpPick = { id: string; title: string }

export type Fields = {
  mode: "message" | "note"
  body: string
  files: File[]
  savedFiles: SavedFile[]
  articles: HelpPick[]
  macro?: MacroPick
  design?: DesignPick
  from: string | null
  to?: string | null
  cc?: string[]
  bcc: string[]
  taken: Taken[]
  source?: Source
  unsigned: boolean
}

export const EMPTY: Omit<Fields, "mode"> = {
  body: "",
  files: [],
  savedFiles: [],
  articles: [],
  macro: undefined,
  design: undefined,
  from: null,
  to: undefined,
  cc: undefined,
  bcc: [],
  taken: [],
  source: undefined,
  unsigned: false,
}

export function withDraft(body: string, taken: Taken[], { id, body: written }: { id: string; body: string }) {
  const text = written.replaceAll("\r\n", "\n")
  const own = body.trim()
  if (!own || (taken.length === 1 && own === taken[0].text.trim()))
    return { body: text, taken: [takenAt(id, text, 0)], own: false }
  const start = `${body.trimEnd()}\n\n`
  const next = start + text
  return {
    body: next,
    taken: [...followEdit(taken, body, next), takenAt(id, text, start.length)],
    own: true,
  }
}

type Patch = Partial<Fields> | ((f: Fields) => Partial<Fields>)

export function patched(f: Fields, patch: Patch): Fields {
  const change = typeof patch === "function" ? patch(f) : patch
  const all = { ...f, ...change }
  const next = all.body.trim() ? all : { ...all, source: undefined }
  return change.taken ? next : { ...next, taken: followEdit(f.taken, f.body, next.body) }
}

export function useFields(key: string) {
  const [fields, setFields] = useState<Fields>(() => {
    const { taken, from, bcc, ...d } = readDraft(key)
    return { ...EMPTY, ...d, from: from ?? null, bcc: bcc ?? [], taken: taken ?? [] }
  })
  const set = useCallback((patch: Patch) => setFields((f) => patched(f, patch)), [])
  return [fields, set] as const
}

export type SetFields = (patch: Patch) => void

export function useKeptFields(
  key: string,
  fields: Fields,
  {
    paused,
    reloads,
    gone,
    savedId,
    stored,
  }: { paused: boolean; reloads: boolean; gone: Taken[]; savedId?: string; stored: boolean }
) {
  useEffect(() => {
    if (paused) return
    const { mode, body, files, savedFiles, articles, macro, to, cc, bcc, design, from, taken, source } = fields
    writeDraft(
      key,
      {
        mode,
        body,
        files,
        savedFiles,
        articles,
        macro,
        to,
        cc,
        bcc,
        design,
        from: from ?? undefined,
        taken,
        source,
      },
      reloads
        ? {
            mode,
            ...withoutDrafts(body, taken, gone),
            source: gone.some((x) => x.id === source?.id) ? undefined : source,
            to,
            cc,
            bcc,
            design,
            from: from ?? undefined,
            savedId,
            stored,
          }
        : undefined
    )
  }, [key, fields, paused, reloads, gone, savedId, stored])
  const empty = !fields.body.trim()
  useEffect(() => {
    if (empty) clearSendFailure(key)
  }, [key, empty])
}
