import { keepPreviousData, useQuery } from "@tanstack/react-query"

import { addDays, useReportZone } from "@/features/reports/data"
import type { ReportPeriod } from "@/features/reports/period"
import { customerMessage } from "@/features/settings/ai/savedQuestions"
import { api, unwrap, type AiPurpose, type AiReport, type ConversationListItem, type Message } from "@/lib/api"
import { saveDownload } from "@/lib/download"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function useAiReport({ range, product, valid }: ReportPeriod, enabled: boolean) {
  const { workspaceId: ws, canManage } = useSession()
  const { timezone } = useReportZone()
  const query = { ...range, timezone, inbox_id: product || undefined }
  return useQuery({
    queryKey: [...keys.stats(ws), "ai-report", canManage, query],
    queryFn: () => unwrap(api.GET("/v1/ai/report", { params: { query } })),
    enabled: valid && enabled,
    select: (r) => (canManage ? r : { ...r, cost: undefined }),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  })
}

export function didNothing(r: AiReport) {
  const { drafts, ratings, cost } = r
  const counts = [
    r.conversations_answered,
    r.handed_over,
    r.marked_wrong,
    drafts.sent_unchanged,
    drafts.sent_edited,
    drafts.discarded,
    ratings.ai.good,
    ratings.ai.bad,
    cost?.total_usd,
  ]
  return !counts.some(Boolean)
}

export function costDays({ from, to, cost }: AiReport, today: string) {
  const costs = new Map(cost?.days.map((d) => [d.day, d.cost_usd]))
  const last = to < today ? to : today
  const rows: { at: string; cost: number }[] = []
  for (let at = from; at <= last; at = addDays(at, 1)) rows.push({ at, cost: costs.get(at) ?? 0 })
  return rows
}

const QUESTION_MOST = 120

function shortened(question: string) {
  const text = question.trim().replace(/\s+/g, " ")
  const letters = [...text]
  if (letters.length <= QUESTION_MOST) return text
  const cut = letters.slice(0, QUESTION_MOST).join("")
  const space = cut.lastIndexOf(" ")
  return `${(space > QUESTION_MOST / 2 ? cut.slice(0, space) : cut).trimEnd()}…`
}

export function askedIn({ subject, ai, last_message: last }: ConversationListItem, newestFirst: Message[]) {
  if (subject.trim()) return subject.trim()
  const before = (m: { created_at: string }) => !ai || Date.parse(m.created_at) <= Date.parse(ai.since)
  const asked = customerMessage(newestFirst.filter(before))?.text
  return shortened(asked ?? (last?.author_type === "contact" && before(last) ? last.text : ""))
}

function cell(value: string | number) {
  const text = String(value)
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`
}

export function aiReportCsv(r: AiReport, inboxName: (id: string) => string) {
  const { drafts, ratings, cost } = r
  const rows: (string | number)[][] = [
    ["figure", "key", "name", "value"],
    ["conversations_answered", "", "", r.conversations_answered],
    ["closed_without_person", "", "", r.closed_without_person],
    ["handed_over", "", "", r.handed_over],
    ...r.handover_reasons.map((x) => ["handed_over_by_reason", x.reason, "", x.count]),
    ["drafts_sent_unchanged", "", "", drafts.sent_unchanged],
    ["drafts_sent_edited", "", "", drafts.sent_edited],
    ["drafts_discarded", "", "", drafts.discarded],
    ["ratings_good", "ai", "", ratings.ai.good],
    ["ratings_bad", "ai", "", ratings.ai.bad],
    ["ratings_good", "team", "", ratings.team.good],
    ["ratings_bad", "team", "", ratings.team.bad],
    ["marked_wrong", "", "", r.marked_wrong],
  ]
  if (cost)
    rows.push(
      ["cost_usd", "", "", cost.total_usd],
      ...cost.days.map((x) => ["cost_usd_by_utc_day", x.day, "", x.cost_usd]),
      ...cost.inboxes.map((x) => [
        "cost_usd_by_inbox",
        x.inbox_id ?? "",
        x.inbox_id ? inboxName(x.inbox_id) : "",
        x.cost_usd,
      ]),
      ...cost.purposes.map((x: { purpose: AiPurpose; cost_usd: number }) => [
        "cost_usd_by_purpose",
        x.purpose,
        "",
        x.cost_usd,
      ])
    )
  return rows.map((row) => `${row.map(cell).join(",")}\r\n`).join("")
}

export function downloadAiReport(r: AiReport, inboxName: (id: string) => string) {
  const data = new Blob([aiReportCsv(r, inboxName)], { type: "text/csv" })
  return saveDownload(Promise.resolve({ data, response: new Response() }), `ai-report-${r.from}-${r.to}.csv`)
}
