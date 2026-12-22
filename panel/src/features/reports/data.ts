import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query"

import {
  api,
  joinArrays,
  unwrap,
  type ChannelKind,
  type ConversationListItem,
  type ConversationOrigin,
  type ReportGranularity,
  type ReportGroupBy,
  type ReportMetric,
} from "@/lib/api"
import type { components } from "@/lib/schema.gen"
import { saveDownload } from "@/lib/download"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

const PAGES = 10

type ReportWeekStart = components["schemas"]["ReportWeekStart"]

export function dayStart(daysAgo: number, from = new Date()) {
  const d = new Date(from)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - daysAgo)
  return d
}

export function dayKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

export function useRecentConversations(since: string, productId: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.stats(ws), "recent", since, productId],
    queryFn: async () => {
      const items: ConversationListItem[] = []
      let cursor: string | undefined
      for (let i = 0; i < PAGES; i++) {
        const page = await unwrap(
          api.GET("/v1/conversations", {
            params: {
              query: {
                product_inbox_id: productId || undefined,
                purpose: productId ? undefined : "support",
                cursor,
                limit: 100,
              },
            },
          })
        )
        const fresh = page.items.filter((c) => (c.last_activity_at ?? c.created_at ?? "") >= since)
        items.push(...fresh)
        cursor = page.next_cursor
        if (!cursor || fresh.length < page.items.length) return { items, complete: true }
      }
      return { items, complete: false }
    },
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  })
}

export function createdSince(items: ConversationListItem[], since: string) {
  return items.filter((c) => (c.created_at ?? "") >= since)
}

export function ratedSince(items: ConversationListItem[], since: string) {
  return items
    .filter((c) => c.rating && c.rating.rated_at >= since)
    .sort((a, b) => b.rating!.rated_at.localeCompare(a.rating!.rated_at))
}

export function share(good: number, bad: number) {
  return good + bad > 0 ? good / (good + bad) : undefined
}

export type ReportQuery = {
  from: string
  to: string
  granularity: ReportGranularity
  group_by?: ReportGroupBy | ReportGroupBy[]
  metrics?: ReportMetric[]
  product_inbox_id?: string
  channel_kind?: ChannelKind
  label_id?: string
  team_id?: string
  member_id?: string
  origin?: ConversationOrigin
}

export type ReportZone = { timezone: string; week_start: ReportWeekStart }

export function useReportZone(): ReportZone {
  const { me, membership } = useSession()
  const { timezone, week_start } = membership.workspace
  return {
    timezone: me.person.time_zone ?? timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    week_start,
  }
}

function reportParams(q: ReportQuery, zone: ReportZone) {
  return {
    ...q,
    ...zone,
    group_by: q.group_by === undefined ? undefined : [q.group_by].flat(),
    product_inbox_id: q.product_inbox_id || undefined,
    label_id: q.label_id || undefined,
    team_id: q.team_id || undefined,
    member_id: q.member_id || undefined,
  }
}

function reportQuery(ws: string, q: ReportQuery, zone: ReportZone) {
  const query = reportParams(q, zone)
  return {
    queryKey: [...keys.stats(ws), "report", query],
    queryFn: () => unwrap(api.GET("/v1/reports", { params: { query }, querySerializer: joinArrays("group_by") })),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  }
}

export function useReport(q: ReportQuery, enabled = true) {
  const { workspaceId: ws } = useSession()
  const zone = useReportZone()
  return useQuery({ ...reportQuery(ws, q, zone), enabled })
}

export function useProductReports(productIds: string[], q: ReportQuery) {
  const { workspaceId: ws } = useSession()
  const zone = useReportZone()
  return useQueries({ queries: productIds.map((id) => reportQuery(ws, { ...q, product_inbox_id: id }, zone)) })
}

export function downloadReport(q: ReportQuery, zone: ReportZone) {
  return saveDownload(
    api.GET("/v1/reports/export", {
      params: { query: reportParams(q, zone) },
      querySerializer: joinArrays("group_by"),
      parseAs: "blob",
    }),
    `yuva-report-${q.from}-${q.to}.csv`
  )
}

function hoursParams(q: ReportQuery, zone: ReportZone) {
  return {
    from: q.from,
    to: q.to,
    timezone: zone.timezone,
    product_inbox_id: q.product_inbox_id || undefined,
    channel_kind: q.channel_kind,
    label_id: q.label_id || undefined,
    team_id: q.team_id || undefined,
    member_id: q.member_id || undefined,
    origin: q.origin,
  }
}

export function useReportHours(q: ReportQuery, enabled = true) {
  const { workspaceId: ws } = useSession()
  const query = hoursParams(q, useReportZone())
  return useQuery({
    queryKey: [...keys.stats(ws), "report-hours", query],
    queryFn: () => unwrap(api.GET("/v1/reports/hours", { params: { query } })),
    enabled,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  })
}

export function downloadReportHours(q: ReportQuery, zone: ReportZone) {
  return saveDownload(
    api.GET("/v1/reports/hours/export", { params: { query: hoursParams(q, zone) }, parseAs: "blob" }),
    `report-hours-${q.from}-${q.to}.csv`
  )
}

export function addDays(key: string, n: number) {
  const [y, m, d] = key.split("-").map(Number)
  return dayKey(new Date(y!, m! - 1, d! + n))
}

export function daysBetween(from: string, to: string) {
  const a = new Date(`${from}T00:00:00Z`).getTime()
  const b = new Date(`${to}T00:00:00Z`).getTime()
  return Math.round((b - a) / 86400000) + 1
}
