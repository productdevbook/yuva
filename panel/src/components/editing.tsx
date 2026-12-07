import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react"

type Editing = {
  openId: string | null
  focusTick: number
  request: (id: string) => boolean
  close: (id: string) => void
  setDirty: (id: string, dirty: boolean) => void
}

const EditingContext = createContext<Editing>({
  openId: null,
  focusTick: 0,
  request: () => false,
  close: () => {},
  setDirty: () => {},
})

export function EditingProvider({ children }: { children: React.ReactNode }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [focusTick, setFocusTick] = useState(0)
  const dirty = useRef(new Set<string>())
  const request = useCallback(
    (id: string) => {
      if (openId && openId !== id && dirty.current.has(openId)) {
        setFocusTick((n) => n + 1)
        return false
      }
      setOpenId(id)
      return true
    },
    [openId]
  )
  const close = useCallback((id: string) => {
    dirty.current.delete(id)
    setOpenId((now) => (now === id ? null : now))
  }, [])
  const setDirty = useCallback((id: string, on: boolean) => {
    if (on) dirty.current.add(id)
    else dirty.current.delete(id)
  }, [])
  const value = useMemo(
    () => ({ openId, focusTick, request, close, setDirty }),
    [openId, focusTick, request, close, setDirty]
  )
  return <EditingContext value={value}>{children}</EditingContext>
}

export function useEditing() {
  return useContext(EditingContext)
}

const RowContext = createContext<{ id: string; close: () => void } | null>(null)

export const RowProvider = RowContext.Provider

export function useRow() {
  const row = useContext(RowContext)
  if (!row) throw new Error("useRow outside SettingRow")
  return row
}
