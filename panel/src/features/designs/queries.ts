import { useQuery } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import { useSession } from "@/lib/session"

export function useDesignLocales(designId: string) {
  const { workspaceId: ws, canManage } = useSession()
  return (
    useQuery({
      queryKey: ["ws", ws, "designs", "locales", designId],
      queryFn: async () => {
        const { document } = await unwrap(api.GET("/v1/email-designs/{designId}", { params: { path: { designId } } }))
        const { locale, translations } = document as { locale?: string; translations?: Record<string, unknown> }
        const others = Object.keys(translations ?? {})
        return locale && others.length > 0 ? [locale, ...others.toSorted()] : []
      },
      staleTime: 60_000,
      enabled: canManage,
    }).data ?? []
  )
}
