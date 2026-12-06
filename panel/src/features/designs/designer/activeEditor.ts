import type { Editor } from "@tiptap/core"
import { useSyncExternalStore } from "react"

export type EditorMode = "rich" | "inline" | "plain"

type Active = { editor: Editor; mode: EditorMode; owner: string } | null

let active: Active = null
const listeners = new Set<() => void>()

export function setActiveEditor(a: Active) {
  active = a
  listeners.forEach((l) => l())
}

export function clearActiveEditor(owner?: string) {
  if (active && (!owner || active.owner === owner)) setActiveEditor(null)
}

export function useActiveEditor() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => active
  )
}
