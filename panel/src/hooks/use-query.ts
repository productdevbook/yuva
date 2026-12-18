import { useRoute } from "@hamur/adapter-react"
import { useMemo } from "react"

export const queryString = (fullPath: string) => new URL(fullPath, location.origin).search

export function useQueryString() {
  return queryString(useRoute().fullPath)
}

export function useQueryParams() {
  const search = useQueryString()
  return useMemo(() => new URLSearchParams(search), [search])
}
