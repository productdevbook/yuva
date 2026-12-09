import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { api, unwrap, type ContactBulkFailure, type ContactUpdate, type ConversationCreate } from "@/lib/api"
import { keys } from "@/lib/keys"
import { applyEvent } from "@/lib/live"
import { useSession } from "@/lib/session"
import { useLiveContext } from "@/lib/workspace"

export type Attributes = Record<`attribute.${string}`, string>

export type DirectoryQuery = {
  q?: string
  kind?: "known" | "visitor"
  has_open?: boolean
  product_inbox_id?: string
  sort?: "created" | "last_seen"
}

export function contactQuery(base: DirectoryQuery, attributes: Attributes) {
  return { ...base, ...attributes } as DirectoryQuery
}

export function duplicatesKey(ws: string) {
  return ["ws", ws, "contact-duplicates"] as const
}

export function useContact(id: string | undefined) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.contact(ws, id ?? ""),
    queryFn: () => unwrap(api.GET("/v1/contacts/{contactId}", { params: { path: { contactId: id! } } })),
    enabled: !!id,
    staleTime: 60_000,
  })
}

function contactPresenceQuery(ws: string, id: string | undefined) {
  return {
    queryKey: keys.contactPresence(ws, id ?? ""),
    queryFn: () => unwrap(api.GET("/v1/contacts/{contactId}/presence", { params: { path: { contactId: id! } } })),
    enabled: !!id,
    refetchOnWindowFocus: "always" as const,
  }
}

export function useContactPresence(id: string | undefined) {
  const { workspaceId: ws } = useSession()
  return useQuery(contactPresenceQuery(ws, id))
}

export function useCachedOnline(id: string, listed: boolean | undefined) {
  const { workspaceId: ws } = useSession()
  const cached = useQuery({ ...contactPresenceQuery(ws, id), enabled: false }).data
  return cached?.online ?? listed ?? false
}

export function useContactSearch(q: string, enabled: boolean) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.contactSearch(ws), q],
    queryFn: () =>
      unwrap(api.GET("/v1/contacts", { params: { query: { q: q || undefined, limit: 20 } } })).then((r) => r.items),
    enabled,
    placeholderData: (prev) => prev,
  })
}

export function useContactConversationCount(contactId: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.contactConversationCount(ws, contactId),
    queryFn: () =>
      unwrap(api.GET("/v1/conversations", { params: { query: { contact_id: contactId, limit: 100 } } })).then((r) => ({
        count: r.items.length,
        more: !!r.next_cursor,
      })),
  })
}

export function useMergeContact(targetId: string) {
  const qc = useQueryClient()
  const live = useLiveContext()
  return useMutation({
    mutationFn: ({ sourceId, prefer }: { sourceId: string; prefer: string[] }) =>
      unwrap(
        api.POST("/v1/contacts/{contactId}/merge", {
          params: { path: { contactId: targetId } },
          body: { source_id: sourceId, prefer: prefer.length > 0 ? prefer : undefined },
        })
      ),
    onSuccess: (data, { sourceId }) => {
      applyEvent(qc, live, { type: "contact.updated", data })
      applyEvent(qc, live, { type: "contact.deleted", data: { id: sourceId, merged_into_id: data.id } })
      void qc.invalidateQueries({ queryKey: keys.contactSearch(live.ws) })
      void qc.invalidateQueries({ queryKey: duplicatesKey(live.ws) })
    },
  })
}

export function useClearUndeliverable(contactId: string) {
  const update = useUpdateContact(contactId)
  return { ...update, mutate: (email: string) => update.mutate({ clear_undeliverable: [email] }) }
}

export type DirectoryFilter = { kind?: "known" | "visitor"; open?: boolean }

export function useContactDirectory(
  q: string,
  filter: DirectoryFilter,
  productId?: string,
  sort: "created" | "last_seen" = "last_seen",
  attributes: Attributes = {}
) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: [
      ...keys.contactSearch(ws),
      "directory",
      q,
      filter.kind ?? "",
      !!filter.open,
      productId ?? "",
      sort,
      attributes,
    ],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/contacts", {
          params: {
            query: {
              ...contactQuery(
                {
                  q: q || undefined,
                  product_inbox_id: productId || undefined,
                  kind: filter.kind,
                  has_open: filter.open ? true : undefined,
                  sort: q ? undefined : sort,
                },
                attributes
              ),
              cursor: pageParam,
              limit: 50,
            },
          },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
    placeholderData: (prev) => prev,
  })
}

export function useContactSummary(id: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.contactSummary(ws, id),
    queryFn: () => unwrap(api.GET("/v1/contacts/{contactId}/summary", { params: { path: { contactId: id } } })),
  })
}

export function useContactNotes(id: string) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: keys.contactNotes(ws, id),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/contacts/{contactId}/notes", {
          params: { path: { contactId: id }, query: { cursor: pageParam, limit: 50 } },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
  })
}

export function useAddContactNote(id: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (body: string) =>
      unwrap(api.POST("/v1/contacts/{contactId}/notes", { params: { path: { contactId: id } }, body: { body } })),
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.contactNotes(ws, id) }),
  })
}

export function useDeleteContactNote(id: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (noteId: string) =>
      unwrap(api.DELETE("/v1/contacts/{contactId}/notes/{noteId}", { params: { path: { contactId: id, noteId } } })),
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.contactNotes(ws, id) }),
  })
}

export function useUpdateContact(contactId: string) {
  const qc = useQueryClient()
  const live = useLiveContext()
  return useMutation({
    mutationFn: (body: ContactUpdate) =>
      unwrap(api.PATCH("/v1/contacts/{contactId}", { params: { path: { contactId } }, body })),
    onSuccess: (data) => applyEvent(qc, live, { type: "contact.updated", data }),
  })
}

export function useCreateContact() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (body: { name?: string; emails?: string[] }) => unwrap(api.POST("/v1/contacts", { body })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.contactSearch(ws) }),
  })
}

export function useCreateConversation() {
  const qc = useQueryClient()
  const live = useLiveContext()
  return useMutation({
    mutationFn: (body: ConversationCreate) => unwrap(api.POST("/v1/conversations", { body })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.conversationLists(live.ws) }),
  })
}

export function useContactVisits(id: string) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: keys.contactVisits(ws, id),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/contacts/{contactId}/visits", {
          params: { path: { contactId: id }, query: { limit: 5, cursor: pageParam } },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
    staleTime: 60_000,
    retry: false,
  })
}

export function useContactDeletionPreview(id: string, enabled: boolean) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.contact(ws, id), "deletion-preview"],
    queryFn: () =>
      unwrap(api.GET("/v1/contacts/{contactId}/deletion-preview", { params: { path: { contactId: id } } })),
    enabled,
    gcTime: 0,
  })
}

function useRefreshAfterContactDelete() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return () => {
    void qc.invalidateQueries({ queryKey: keys.contactSearch(ws) })
    void qc.invalidateQueries({ queryKey: keys.conversationLists(ws) })
    void qc.invalidateQueries({ queryKey: keys.counts(ws) })
    void qc.invalidateQueries({ queryKey: duplicatesKey(ws) })
  }
}

export function useDeleteContact(id: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const refresh = useRefreshAfterContactDelete()
  return useMutation({
    mutationFn: () => unwrap(api.DELETE("/v1/contacts/{contactId}", { params: { path: { contactId: id } } })),
    onSuccess: () => {
      qc.removeQueries({ queryKey: keys.contact(ws, id) })
      refresh()
    },
  })
}

export function useBlockContacts() {
  const qc = useQueryClient()
  const live = useLiveContext()
  return useMutation({
    mutationFn: async ({ ids, blocked }: { ids: string[]; blocked: boolean }) => {
      const results = await Promise.allSettled(
        ids.map((contactId) =>
          unwrap(api.PATCH("/v1/contacts/{contactId}", { params: { path: { contactId } }, body: { blocked } }))
        )
      )
      const done = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))
      for (const data of done) applyEvent(qc, live, { type: "contact.updated", data })
      return { done: done.length, failed: results.length - done.length }
    },
  })
}

export function useDeleteContacts() {
  const refresh = useRefreshAfterContactDelete()
  return useMutation({
    mutationFn: async (ids: string[]) => {
      let deleted = 0
      const failed: ContactBulkFailure[] = []
      for (let at = 0; at < ids.length; at += 100) {
        const chunk = ids.slice(at, at + 100)
        const r = await unwrap(api.POST("/v1/contacts/delete", { body: { ids: chunk, confirm_count: chunk.length } }))
        deleted += r.deleted
        failed.push(...r.failed)
      }
      return { deleted, failed }
    },
    onSettled: refresh,
  })
}
