import { msg } from "@lingui/core/macro"
import { useSyncExternalStore } from "react"

import { i18n } from "@/i18n"

export type ToastOptions = {
  id: string
  duration: number
  action?: { label: string; onAction: () => void }
  onDismiss?: () => void
}

type Show = (text: string, options: ToastOptions) => void

const ID = "result"

let show: Show | undefined
let waiting: Parameters<Show>[] = []
let needed = false
const listeners = new Set<() => void>()

export function useToastsNeeded() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => needed
  )
}

export function connectToasts(next: Show) {
  show = next
  for (const args of waiting) next(...args)
  waiting = []
  return () => {
    show = undefined
  }
}

export function showToast(...args: Parameters<Show>) {
  if (show) return show(...args)
  waiting.push(args)
  needed = true
  listeners.forEach((l) => l())
}

export function toast(text: string, undo?: () => unknown) {
  showToast(text, {
    id: ID,
    duration: undo ? 6000 : 3000,
    action: undo && { label: i18n._(msg`Undo`), onAction: () => void undo() },
  })
}
