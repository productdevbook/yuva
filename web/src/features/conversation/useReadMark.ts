import { useEffect, useRef } from "react"

import { useAutoOpened } from "@/components/common/autoOpen"
import { useMarkRead } from "@/features/conversation/queries"

export function useReadMark(id: string, lastId: string | undefined, trashed: boolean) {
  const { mutate: mark } = useMarkRead(id)
  const marked = useRef<string | null>(null)
  const autoOpened = useAutoOpened()
  useEffect(() => {
    const go = () => {
      if (autoOpened || trashed || !lastId || marked.current === lastId || document.visibilityState !== "visible")
        return
      marked.current = lastId
      mark(lastId)
    }
    go()
    document.addEventListener("visibilitychange", go)
    return () => document.removeEventListener("visibilitychange", go)
  }, [autoOpened, lastId, mark, trashed])
  return () => {
    marked.current = lastId ?? null
  }
}
