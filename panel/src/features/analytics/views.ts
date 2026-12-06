import { useLingui } from "@lingui/react/macro"

import { useAnalyticsProperties } from "@/features/analytics/properties"
import { useAnalyticsText } from "@/features/analytics/text"
import type { AnalyticsProperty } from "@/lib/api"
import { productOf, useProduct, useProducts } from "@/lib/products"

export const VIEWS = [
  "overview",
  "realtime",
  "pages",
  "sources",
  "locations",
  "devices",
  "events",
  "goals",
  "funnels",
  "retention",
  "support",
  "settings",
] as const
export type ViewKey = (typeof VIEWS)[number]

export function useViewNames(): Record<ViewKey, string> {
  const { t } = useLingui()
  const text = useAnalyticsText()
  return {
    overview: t`Overview`,
    realtime: t`Realtime`,
    pages: text.title.pages,
    sources: t`Sources`,
    locations: t`Locations`,
    devices: t`Devices`,
    events: t`Events`,
    goals: t`Goals`,
    funnels: t`Funnels`,
    retention: t`Retention`,
    support: t`Questions`,
    settings: t`Settings`,
  }
}

export function viewLink(id: string, v: ViewKey, search = "") {
  return `/analytics/${id}${v === "overview" ? "" : `/${v}`}${search}`
}

export function useScopedProperties() {
  const product = useProduct().id
  const products = useProducts()
  const list = useAnalyticsProperties()
  const inScope = (p: AnalyticsProperty) => !product || productOf(products, p.inbox_id ?? null)?.id === product
  return {
    list,
    items: (list.data?.items ?? []).filter(inScope),
    inScope,
    ready: !!products && !list.isPending,
  }
}
