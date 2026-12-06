import { useEffect } from "react"

import { useLatest } from "@/hooks/use-latest"

export function useAltKey(code: string, run: () => void) {
  const latest = useLatest(run)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.metaKey || e.ctrlKey || e.code !== code) return
      e.preventDefault()
      latest.current()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [code, latest])
}
