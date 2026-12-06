import { useDocsSites, type DocsScope } from "@/features/docs/queries"
import { useAddress } from "@/hooks/use-address"
import type { DocsDays } from "@/lib/keys"
import { useProductInbox } from "@/lib/products"

export const WINDOWS: DocsDays[] = [7, 30, 90]

export function useDocsScope(): DocsScope & { sites: { origin: string; name?: string }[] } {
  const { params } = useAddress()
  const inboxId = useProductInbox()
  const days = WINDOWS.find((d) => String(d) === params.get("days")) ?? 30
  const sites = new Map<string, string | undefined>()
  for (const { origin, channel_name } of useDocsSites(inboxId, days).data ?? [])
    sites.set(origin, sites.get(origin) ?? channel_name)
  const asked = params.get("site") ?? ""
  return {
    inboxId,
    days,
    site: sites.has(asked) ? asked : "",
    sites: [...sites].map(([origin, name]) => ({ origin, name })),
  }
}
