import { Navigate, useRoute } from "@hamur/adapter-react"

import { useQueryParams } from "@/hooks/use-query"
import { address } from "@/lib/address"

export function OldAddress({ to, set = {} }: { to: string; set?: Record<string, string | undefined> }) {
  const { hash } = useRoute()
  const params = new URLSearchParams(useQueryParams())
  for (const [key, value] of Object.entries(set)) if (value && !params.has(key)) params.set(key, value)
  return <Navigate to={address(to, params, hash)} replace />
}
