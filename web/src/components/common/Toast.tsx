import { msg } from "@lingui/core/macro"
import { lazy, Suspense, useSyncExternalStore } from "react"

import { i18n } from "@/i18n"

const load = () => import("@/components/common/ToastHost")
const Host = lazy(() => load().then((m) => ({ default: m.ToastHost })))

let asked = false
const listeners = new Set<() => void>()

export function toast(text: React.ReactNode, undo?: () => void, label?: string) {
  asked = true
  listeners.forEach((l) => l())
  void load()
    .then((m) => m.ready)
    .then((show) => {
      show.dismiss()
      show(text, {
        duration: undo ? 6000 : 2200,
        action: undo ? { label: label ?? i18n._(msg`Undo`), onClick: undo } : undefined,
        classNames: { actionButton: "toast-undo" },
      })
    })
}

export function Toaster() {
  const on = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => {
        listeners.delete(l)
      }
    },
    () => asked
  )
  return <Suspense fallback={null}>{on && <Host />}</Suspense>
}
