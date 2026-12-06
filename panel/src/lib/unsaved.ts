import { useEffect, useId, useSyncExternalStore } from "react"

const dirty = new Set<string>()
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function useUnsaved(changed: boolean) {
  const id = useId()
  useEffect(() => {
    if (!changed) return
    dirty.add(id)
    emit()
    return () => {
      dirty.delete(id)
      emit()
    }
  }, [changed, id])
}

export function useHasUnsaved() {
  return useSyncExternalStore(subscribe, () => dirty.size > 0)
}
