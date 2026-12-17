import { useRoute, useRouter } from "@hamur/adapter-react"

import { useQueryParams } from "@/hooks/use-query"
import { useReplace } from "@/hooks/use-replace"
import { address } from "@/lib/address"

export function useAddress() {
  const { path } = useRoute()
  const { navigate } = useRouter()
  const replace = useReplace()
  const params = useQueryParams()
  const changed = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    return address(path, next)
  }
  return {
    params,
    set: (changes: Record<string, string>) => void replace(changed(changes), { shallow: true }),
    open: (changes: Record<string, string>) => void navigate(changed(changes)),
  }
}
