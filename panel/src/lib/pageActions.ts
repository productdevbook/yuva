import { useEffect } from "react"

import { useHotkeys } from "@/hooks/use-hotkeys"
import { useLatest } from "@/hooks/use-latest"

export type PageAction = {
  id: string
  label: string
  keys?: string
  run: () => void
  destructive?: boolean
  quiet?: boolean
  checked?: boolean
}

export type ActionGroup = { title: string; actions: PageAction[] }

const open = new Set<React.RefObject<ActionGroup>>()

export function usePageActions(group: ActionGroup, hotkeys = true) {
  const ref = useLatest(group)
  useEffect(() => {
    open.add(ref)
    return () => {
      open.delete(ref)
    }
  }, [ref])
  useHotkeys(Object.fromEntries(group.actions.flatMap((a) => (a.keys ? [[a.keys, () => a.run()]] : []))), hotkeys)
}

export function currentActions() {
  return [...open].map((r) => r.current).filter((g) => g.actions.length > 0)
}
