import { useRoute } from "@hamur/adapter-react"

import { useAddress } from "@/hooks/use-address"

export function useDrawer(key: string) {
  const { fullPath } = useRoute()
  const { params, set } = useAddress()
  return {
    id: params.get(key) ?? "",
    to: (value: string) => {
      const next = new URLSearchParams(params)
      next.set(key, value)
      return `${new URL(fullPath, location.origin).pathname}?${next}`
    },
    close: () => set({ [key]: "" }),
  }
}
