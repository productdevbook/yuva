import { Navigate, useLocation } from "react-router"

export function OldAddress({ to, set = {} }: { to: string; set?: Record<string, string | undefined> }) {
  const { search, hash } = useLocation()
  const params = new URLSearchParams(search)
  for (const [key, value] of Object.entries(set)) if (value && !params.has(key)) params.set(key, value)
  const query = params.toString()
  return <Navigate to={{ pathname: to, search: query ? `?${query}` : "", hash }} replace />
}
