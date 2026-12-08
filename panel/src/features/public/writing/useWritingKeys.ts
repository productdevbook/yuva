import { useEffect } from "react"

import type { AreaHandle } from "@/features/public/writing/MarkdownArea"
import type { Writing, Written } from "@/features/public/writing/useWriting"
import { useLatest } from "@/hooks/use-latest"

export function useWritingKeys<T extends Written>(
  area: React.RefObject<AreaHandle | null>,
  state: {
    w: Writing<T>
    primary?: { run: () => void; done: boolean }
    toggle: (pane: "preview" | "original") => void
    translated: boolean
  }
) {
  const keys = useLatest(state)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return
      const now = keys.current
      const withMod = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey
      const inText = area.current?.focused()
      const run = withMod
        ? {
            KeyS: () => void now.w.save(),
            Enter: () => now.primary && !now.primary.done && now.primary.run(),
            ...(inText ? { KeyB: () => area.current?.format("bold"), KeyI: () => area.current?.format("italic") } : {}),
          }[e.code]
        : e.altKey && !e.metaKey && !e.ctrlKey
          ? {
              KeyK: () => area.current?.format("link"),
              KeyI: () => area.current?.pickImage(),
              KeyP: () => now.toggle("preview"),
              KeyC: () => now.translated && now.toggle("original"),
            }[e.code]
          : undefined
      if (!run) return
      e.preventDefault()
      run()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [keys, area])
}
