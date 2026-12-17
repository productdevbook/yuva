import { useRoute } from "@hamur/adapter-react"
import { useMemo } from "react"

export function queryString(fullPath: string) {
  const address = fullPath.split("#", 1)[0]
  const at = address.indexOf("?")
  return at < 0 || at === address.length - 1 ? "" : address.slice(at)
}

export function useQueryString() {
  return queryString(useRoute().fullPath)
}

export function useQueryParams() {
  const search = useQueryString()
  return useMemo(() => new URLSearchParams(search), [search])
}
