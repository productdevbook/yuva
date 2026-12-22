import { useCallback, useRef } from "react"

import type { ReplyChoice } from "@/features/conversation/composer/choices"
import type { Message } from "@/lib/api"

export type ReplyHandle = {
  focus: (mode?: "message" | "note") => void
  attach: () => void
  takeSuggestion: () => void
  draftWithAi: () => void
  quote: (text: string) => void
  article: () => void
  design: () => void
  addFiles: (files: File[]) => void
  insert: (choice: ReplyChoice) => void
  recipients: () => void
  signature: () => void
  sendAs: () => void
  emoji: () => void
  insertMenu: () => void
  replyAll: (all: boolean, m?: Message) => void
  edit: (m: Message) => void
  adopt: (m: Message) => void
}

type Call = (h: ReplyHandle) => void

export function useComposer() {
  const handle = useRef<ReplyHandle | null>(null)
  const waiting = useRef<Call[]>([])
  const bind = useCallback((h: ReplyHandle | null) => {
    handle.current = h
    if (h) for (const run of waiting.current.splice(0)) run(h)
  }, [])
  const call = useCallback((run: Call) => {
    if (handle.current) run(handle.current)
    else waiting.current.push(run)
  }, [])
  return { bind, call }
}

export type Composer = ReturnType<typeof useComposer>
