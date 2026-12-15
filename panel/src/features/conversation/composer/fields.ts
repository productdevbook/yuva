import { useCallback, useEffect, useState } from "react"

import type { DesignPick } from "@/features/conversation/design"
import { clearSendFailure } from "@/features/conversation/outbox"
import { readDraft, writeDraft } from "@/features/conversation/drafts"
import type { MacroPick } from "@/features/conversation/macros"

export type HelpPick = { id: string; title: string }

export type Fields = {
  mode: "message" | "note"
  body: string
  files: File[]
  articles: HelpPick[]
  macro?: MacroPick
  design?: DesignPick
  from: string | null
  to?: string | null
  cc?: string[]
  bcc: string[]
  linked: string | null
  unsigned: boolean
}

export const MAX_FILES = 10

export const EMPTY: Omit<Fields, "mode"> = {
  body: "",
  files: [],
  articles: [],
  macro: undefined,
  design: undefined,
  from: null,
  to: undefined,
  cc: undefined,
  bcc: [],
  linked: null,
  unsigned: false,
}

type Patch = Partial<Fields> | ((f: Fields) => Partial<Fields>)

export function useFields(id: string) {
  const [fields, setFields] = useState<Fields>(() => {
    const { suggestionId, from, bcc, ...d } = readDraft(id)
    return { ...EMPTY, ...d, from: from ?? null, bcc: bcc ?? [], linked: suggestionId ?? null }
  })
  const set = useCallback(
    (patch: Patch) => setFields((f) => ({ ...f, ...(typeof patch === "function" ? patch(f) : patch) })),
    []
  )
  return [fields, set] as const
}

export type SetFields = (patch: Patch) => void

export function useKeptFields(id: string, fields: Fields, paused: boolean, reloads: boolean) {
  useEffect(() => {
    if (paused) return
    const { mode, body, files, articles, macro, to, cc, bcc, design, from, linked } = fields
    writeDraft(
      id,
      {
        mode,
        body,
        files,
        articles,
        macro,
        to,
        cc,
        bcc,
        design,
        from: from ?? undefined,
        suggestionId: linked ?? undefined,
      },
      reloads
    )
  }, [id, fields, paused, reloads])
  const empty = !fields.body.trim()
  useEffect(() => {
    if (empty) clearSendFailure(id)
  }, [id, empty])
}
