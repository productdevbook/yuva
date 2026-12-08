import { useEffect, useSyncExternalStore } from "react"

import { useMediaQuery } from "@/hooks/use-media-query"

export type PhoneFrame = { header?: boolean; tabBar?: boolean }

const asks = new Set<PhoneFrame>()
const listeners = new Set<() => void>()
let shown: Required<PhoneFrame> = { header: true, tabBar: true }

function update() {
  const all = [...asks]
  shown = { header: !all.some((a) => a.header === false), tabBar: !all.some((a) => a.tabBar === false) }
  for (const l of listeners) l()
}

function subscribe(onChange: () => void) {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

export function usePhoneFrame({ header, tabBar }: PhoneFrame, enabled = true) {
  useEffect(() => {
    if (!enabled) return
    const ask = { header, tabBar }
    asks.add(ask)
    update()
    return () => {
      asks.delete(ask)
      update()
    }
  }, [header, tabBar, enabled])
}

export function usePhoneChrome() {
  return useSyncExternalStore(subscribe, () => shown)
}

export const PHONE = "(max-width: 639px)"

export function useIsPhone() {
  return useMediaQuery(PHONE)
}
