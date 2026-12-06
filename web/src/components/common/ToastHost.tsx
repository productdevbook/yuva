import { useEffect } from "react"
import { toast } from "sonner"

import { Toaster } from "@/components/ui/sonner"

let mounted: (show: typeof toast) => void
export const ready = new Promise<typeof toast>((resolve) => {
  mounted = resolve
})

function Mounted() {
  useEffect(() => mounted(toast), [])
  return null
}

export function ToastHost() {
  return (
    <>
      <Toaster />
      <Mounted />
    </>
  )
}
