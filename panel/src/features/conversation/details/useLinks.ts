import { useLingui } from "@lingui/react/macro"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { useCurrent } from "@/features/conversation/current"
import { useConversation } from "@/features/conversation/queries"
import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { hostPath, pageOf } from "@/lib/source"

export type LinkRow = {
  id: string
  label: string
  kind: string
  to?: string
  href?: string
  unlink?: () => Promise<unknown>
}

function useSources() {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const { c } = useCurrent()
  const id = c.id
  const broadcast = useQuery({
    queryKey: keys.broadcast(ws, c.broadcast_id ?? ""),
    queryFn: () =>
      unwrap(api.GET("/v1/broadcasts/{broadcastId}", { params: { path: { broadcastId: c.broadcast_id! } } })),
    enabled: !!c.broadcast_id,
    retry: false,
  }).data
  const incidents = useQuery({
    queryKey: keys.conversationIncidents(ws, id),
    queryFn: () =>
      unwrap(
        api.GET("/v1/conversations/{conversationId}/incidents", { params: { path: { conversationId: id } } })
      ).then((r) => r.items),
    retry: false,
  }).data
  const related = useConversation(c.related_conversation_id).data
  return { broadcast, incidents: incidents ?? [], related, noSubject: t`No subject` }
}

export function useLinks(): LinkRow[] {
  const { t } = useLingui()
  const { c, editable } = useCurrent()
  const { broadcast, incidents, related, noSubject } = useSources()
  const conversationId = c.id
  const page = pageOf(c)
  const { idea, latest_page: latest } = c
  const rows: LinkRow[] = []
  if (page) rows.push({ id: "page", kind: t`Page`, label: c.page?.page_title || hostPath(page), href: page })
  if (latest && latest.url !== page)
    rows.push({
      id: "latest-page",
      kind: t`Latest page`,
      label: latest.title || hostPath(latest.url),
      href: latest.url,
    })
  if (c.broadcast_id)
    rows.push({
      id: "broadcast",
      kind: t`Reply to a broadcast`,
      label: broadcast?.name ?? "",
      to: `/broadcasts/${c.broadcast_id}`,
    })
  if (related)
    rows.push({
      id: "related",
      kind: t`Earlier thread`,
      label: related.subject || noSubject,
      to: `/inbox/${related.id}`,
    })
  for (const i of incidents)
    rows.push({
      id: i.id,
      kind: t`Incident`,
      label: i.title,
      to: `/incidents/${i.page.id}/${i.id}`,
      unlink: () =>
        unwrap(
          api.DELETE("/v1/status-pages/{pageId}/incidents/{incidentId}/conversations/{conversationId}", {
            params: { path: { pageId: i.page.id, incidentId: i.id, conversationId } },
          })
        ),
    })
  if (idea)
    rows.push({
      id: idea.id,
      kind: t`Idea`,
      label: idea.title,
      to: `/board/ideas/${idea.id}`,
      unlink: () =>
        unwrap(
          api.DELETE("/v1/discussions/{discussionId}/conversations/{conversationId}", {
            params: { path: { discussionId: idea.id, conversationId } },
          })
        ),
    })
  for (const l of c.issues ?? [])
    rows.push({
      id: l.id,
      kind: `${t`Issue`} · ${l.state}`,
      label: `${l.key} ${l.title}`,
      href: l.url,
      unlink: () =>
        unwrap(
          api.DELETE("/v1/conversations/{conversationId}/issues/{issueLinkId}", {
            params: { path: { conversationId, issueLinkId: l.id } },
          })
        ),
    })
  return editable ? rows : rows.map(({ unlink: _, ...r }) => r)
}

export function useUnlink() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const { c } = useCurrent()
  return useMutation({
    mutationFn: (row: LinkRow) => row.unlink?.() ?? Promise.resolve(),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: keys.conversation(ws, c.id) }),
        qc.invalidateQueries({ queryKey: keys.statusLinked(ws) }),
      ]),
  })
}
