import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type { DirectoryQuery } from "@/features/contact/queries"
import { api, joinArrays, unwrap, type SavedView } from "@/lib/api"
import { saveDownload } from "@/lib/download"
import { keys } from "@/lib/keys"
import { useErrorText } from "@/lib/errors"
import type { components } from "@/lib/schema.gen"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

type S = components["schemas"]
export type ContactCounts = S["ContactCounts"]
export type TimelineItem = S["ContactTimelineItem"]
export type TimelineKind = S["ContactTimelineKind"]

export function useContactCounts(directory: DirectoryQuery) {
  const { workspaceId: ws } = useSession()
  const query = { ...directory, kind: undefined, has_open: undefined, sort: undefined }
  return useQuery({
    queryKey: [...keys.contactSearch(ws), "counts", query],
    queryFn: () => unwrap(api.GET("/v1/contacts/counts", { params: { query } })),
    placeholderData: (prev) => prev,
    staleTime: 30_000,
  })
}

export const MAX_EXPORT_IDS = 100

export function exportPeople(chosen: DirectoryQuery | { id: string[] }) {
  const query = { ...chosen, sort: undefined }
  return saveDownload(api.GET("/v1/contacts/export", { params: { query }, parseAs: "blob" }), "contacts.csv")
}

export function useExportPeople() {
  const errorText = useErrorText()
  return useMutation({ mutationFn: exportPeople, onError: (e) => toast(errorText(e)) })
}

export function useContactTimeline(id: string, kinds: TimelineKind[]) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: [...keys.contact(ws, id), "timeline", kinds],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/contacts/{contactId}/timeline", {
          params: {
            path: { contactId: id },
            query: { kinds: kinds.length > 0 ? kinds : undefined, cursor: pageParam, limit: 25 },
          },
          querySerializer: joinArrays("kinds"),
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
    placeholderData: (prev) => prev,
    staleTime: 30_000,
  })
}

function viewsKey(ws: string) {
  return [...keys.views(ws), "contact"] as const
}

export function useContactViews() {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: viewsKey(ws),
    queryFn: () => unwrap(api.GET("/v1/views", { params: { query: { object: "contact" } } })).then((r) => r.items),
    staleTime: 15_000,
  })
}

export function useContactViewMutations() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const refresh = () => qc.invalidateQueries({ queryKey: viewsKey(ws) })
  const create = useMutation({
    mutationFn: (body: Omit<S["SavedViewCreate"], "object">) =>
      unwrap(api.POST("/v1/views", { body: { ...body, object: "contact" } })),
    onSuccess: refresh,
  })
  const remove = useMutation({
    mutationFn: (view: SavedView) =>
      unwrap(api.DELETE("/v1/views/{viewId}", { params: { path: { viewId: view.id } } })),
    onSuccess: refresh,
  })
  return { create, remove }
}

export function useListNames(enabled: boolean) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.lists(ws), "names"],
    queryFn: () =>
      unwrap(api.GET("/v1/lists", { params: { query: { limit: 100 } } })).then(
        (r) => new Map(r.items.map((l) => [l.id, l.name]))
      ),
    enabled,
    staleTime: 60_000,
  })
}
