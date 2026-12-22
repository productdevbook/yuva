import { useQuery } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export type HelpOption = { id: string; title: string; locale: string; internal: boolean; excerpt?: string }

export function useHelpCenter(inboxId: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.helpCenters(ws),
    queryFn: () => unwrap(api.GET("/v1/help-centers")).then((r) => r.items),
    retry: false,
  }).data?.find((h) => h.inbox_id === inboxId)
}

export function useHelpOptions(center: { id: string; default_locale: string } | undefined, q: string) {
  const { workspaceId: ws } = useSession()
  const centerId = center?.id ?? ""
  return useQuery({
    queryKey: [...keys.helpSearch(ws, centerId, q, ""), "options"],
    queryFn: async (): Promise<HelpOption[]> => {
      const path = { centerId }
      if (q) {
        const found = await unwrap(
          api.GET("/v1/help-centers/{centerId}/search", { params: { path, query: { q, limit: 8 } } })
        )
        return found.items.map((r) => ({
          id: r.article_id,
          title: r.title,
          locale: r.locale,
          internal: r.visibility === "internal",
          excerpt: r.excerpt,
        }))
      }
      const page = await unwrap(
        api.GET("/v1/help-centers/{centerId}/articles", { params: { path, query: { state: "published", limit: 20 } } })
      )
      return page.items.flatMap((a) => {
        const published = a.translations.filter((x) => x.state !== "draft")
        const own = published.find((x) => x.locale === center?.default_locale) ?? published[0]
        return own?.title
          ? [{ id: a.id, title: own.title, locale: own.locale, internal: a.visibility === "internal" }]
          : []
      })
    },
    enabled: !!centerId,
    placeholderData: (previous) => previous,
  })
}
