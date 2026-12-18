import { useRoute, useRouter } from "@hamur/adapter-react"

import { useQueryParams } from "@/hooks/use-query"

export function useAddress() {
  const { query } = useRoute()
  const { navigate } = useRouter()
  const changed = (changes: Record<string, string>) => ({
    hash: "",
    query: { ...query, ...Object.fromEntries(Object.entries(changes).map(([key, value]) => [key, value || null])) },
  })
  return {
    params: useQueryParams(),
    set: (changes: Record<string, string>) =>
      void navigate(changed(changes), { replace: true, shallow: true, block: false }),
    open: (changes: Record<string, string>) => void navigate(changed(changes)),
  }
}
