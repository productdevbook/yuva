import { keepPreviousData, useQueries } from "@tanstack/react-query"

import { num } from "@/features/analytics/text"
import { useScopedProperties } from "@/features/analytics/views"
import { useProductReports, useReport } from "@/features/reports/data"
import type { ReportPeriod } from "@/features/reports/period"
import { api, unwrap, type AnalyticsProperty, type AnalyticsResult, type ReportValues } from "@/lib/api"
import { keys } from "@/lib/keys"
import { productOf, useProducts, type Product } from "@/lib/products"
import { useSession } from "@/lib/session"
import { isSupport } from "@/lib/workspace"

export type Visitors = { now: number; before?: number }

export type SummaryRow = {
  product: Product
  visitors?: Visitors
  properties: AnalyticsProperty[]
  now?: ReportValues
  before?: ReportValues
}

function useVisitors(properties: AnalyticsProperty[], range: { from: string; to: string }) {
  const { workspaceId: ws } = useSession()
  return useQueries({
    queries: properties.map((p) => ({
      queryKey: [...keys.stats(ws), "summary-visitors", p.id, range],
      queryFn: () =>
        unwrap(
          api.POST("/v1/analytics/properties/{propertyId}/query", {
            params: { path: { propertyId: p.id } },
            body: { metrics: ["visitors"], range, compare: { with: "previous" }, limit: 1, insights: false },
          })
        ) as Promise<AnalyticsResult>,
      staleTime: 60_000,
      placeholderData: keepPreviousData,
    })),
  })
}

function useVisitorDays(properties: AnalyticsProperty[], range: { from: string; to: string }) {
  const { workspaceId: ws } = useSession()
  return useQueries({
    queries: properties.map((p) => ({
      queryKey: [...keys.stats(ws), "summary-visitor-days", p.id, range],
      queryFn: () =>
        unwrap(
          api.POST("/v1/analytics/properties/{propertyId}/query", {
            params: { path: { propertyId: p.id } },
            body: { metrics: ["visitors"], dimensions: ["time:day"], range, limit: 100, insights: false },
          })
        ) as Promise<AnalyticsResult>,
      staleTime: 60_000,
      placeholderData: keepPreviousData,
    })),
  })
}

function add(a: Visitors | undefined, b: Visitors) {
  if (!a) return b
  return {
    now: a.now + b.now,
    before: a.before === undefined || b.before === undefined ? undefined : a.before + b.before,
  }
}

export function useSummary(period: ReportPeriod) {
  const products = useProducts()
  const { items: properties, ready } = useScopedProperties()
  const shown = (products ?? []).filter((p) => (period.product ? p.id === period.product : isSupport(p.inbox)))
  const report = useReport(period.query, period.valid)
  const before = useReport(period.previous, period.valid)
  const each = useProductReports(period.valid ? shown.map((p) => p.id) : [], period.query)
  const eachBefore = useProductReports(period.valid ? shown.map((p) => p.id) : [], period.previous)
  const visits = useVisitors(properties, period.range)
  const visitDays = useVisitorDays(properties, period.range)
  const starts = (report.data?.series ?? []).map((s) => s.start.slice(0, 10))
  const daily = starts.map(() => 0)
  for (const q of visitDays)
    for (const r of q.data?.rows ?? []) {
      const day = (r.dimensions[0] ?? "").slice(0, 10)
      const at = starts.findLastIndex((s) => s <= day)
      if (at >= 0) daily[at] += num(r.metrics, "visitors") ?? 0
    }
  const counted = properties.map((p, i) => {
    const d = visits[i]?.data
    return {
      property: p,
      visitors: d ? { now: num(d.totals, "visitors") ?? 0, before: num(d.comparison?.totals, "visitors") } : undefined,
    }
  })
  const rows: SummaryRow[] = shown.map((product, i) => {
    const mine = counted.filter((c) => productOf(products, c.property.inbox_id ?? null)?.id === product.id)
    return {
      product,
      properties: mine.map((m) => m.property),
      visitors: mine.reduce<Visitors | undefined>((sum, m) => (m.visitors ? add(sum, m.visitors) : sum), undefined),
      now: each[i]?.data?.totals,
      before: eachBefore[i]?.data?.totals,
    }
  })
  const visitors = counted.reduce<Visitors | undefined>(
    (sum, c) => (c.visitors ? add(sum, c.visitors) : sum),
    undefined
  )
  return {
    rows,
    properties,
    visitors,
    visitorsLoading: !ready || visits.some((v) => v.isPending),
    visitorDays: visitDays.some((v) => v.isPending) ? undefined : daily,
    now: report.data?.totals,
    before: before.data?.totals,
    built: report.data?.built_until,
    report,
    loading: !products || each.some((r) => r.isPending),
  }
}

export type Summary = ReturnType<typeof useSummary>
