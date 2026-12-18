import { useRouter, type NavigateOptions } from "@hamur/adapter-react"
import { useCallback } from "react"

let running = 0

export function isReplacing() {
  return running > 0
}

export function useReplace() {
  const { replace } = useRouter()
  return useCallback(
    async (to: string, options?: Omit<NavigateOptions, "replace">) => {
      running++
      try {
        await replace(to, options)
      } finally {
        running--
      }
    },
    [replace]
  )
}
