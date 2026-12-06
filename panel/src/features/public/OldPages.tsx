import { useQueries } from "@tanstack/react-query"
import { useLocation, useParams } from "react-router"

import { useChangelogs } from "@/features/changelog/queries"
import { useHelpCenters } from "@/features/help/centerQueries"
import { OldAddress } from "@/features/public/OldAddress"
import { useBoards } from "@/features/roadmap/queries"
import { useStatusPages } from "@/features/status/queries"
import { useAddress } from "@/hooks/use-address"
import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

type Own = { id: string; inbox_id: string }

function ToProduct({
  query,
  id,
  to,
  set,
}: {
  query: { data?: Own[]; isPending: boolean }
  id: string
  to: string
  set?: Record<string, string | undefined>
}) {
  if (query.isPending) return null
  return <OldAddress to={to} set={{ ...set, product: query.data?.find((p) => p.id === id)?.inbox_id }} />
}

export function OldCenter() {
  const { centerId = "" } = useParams()
  const { params } = useAddress()
  const state = params.get("tab") === "drafts" ? "draft" : undefined
  return <ToProduct query={useHelpCenters()} id={centerId} to="/knowledge" set={{ state }} />
}

export function OldChangelog() {
  const { changelogId = "" } = useParams()
  return <ToProduct query={useChangelogs()} id={changelogId} to="/updates" />
}

export function OldBoard() {
  const { boardId = "" } = useParams()
  return <ToProduct query={useBoards()} id={boardId} to="/board" />
}

export function OldStatusPage() {
  const { pageId = "" } = useParams()
  const tab = useLocation().pathname.endsWith("/monitors") ? "monitors" : undefined
  return <ToProduct query={useStatusPages()} id={pageId} to="/status" set={{ tab }} />
}

export function OldMonitor() {
  const { monitorId = "" } = useParams()
  const { workspaceId: ws } = useSession()
  const pages = useStatusPages()
  const lists = useQueries({
    queries: (pages.data ?? []).map(({ id: pageId }) => ({
      queryKey: keys.statusMonitors(ws, pageId),
      queryFn: () =>
        unwrap(api.GET("/v1/status-pages/{pageId}/monitors", { params: { path: { pageId } } })).then((r) => r.items),
    })),
  })
  const found = lists.flatMap((l) => l.data ?? []).find((m) => m.id === monitorId)
  if (found) return <OldAddress to={`/status/monitors/${found.page_id}/${monitorId}`} />
  if (pages.isPending || lists.some((l) => l.isPending)) return null
  return <OldAddress to="/status" set={{ tab: "monitors" }} />
}

export function OldIncident() {
  const { pageId, incidentId } = useParams()
  return <OldAddress to={`/status/incidents/${pageId}/${incidentId}`} />
}

export function OldIdea() {
  const { ideaId } = useParams()
  return <OldAddress to={`/board/ideas/${ideaId}`} />
}

export function OldStatusList() {
  const tab = useLocation().pathname.startsWith("/monitors") ? "monitors" : "incidents"
  return <OldAddress to="/status" set={{ tab }} />
}

export function OldDocs() {
  const queue = useLocation().pathname.endsWith("/queue")
  return <OldAddress to="/docs" set={{ view: queue ? "pending" : undefined }} />
}

export function OldChangelogs() {
  return <OldAddress to="/updates" />
}
