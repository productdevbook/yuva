import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
  api,
  ApiError,
  unwrap,
  type Broadcast,
  type BroadcastAudienceInput,
  type BroadcastBulkChange,
  type BroadcastKind,
  type BroadcastTriggerInput,
  type TriggeredEnrollmentState,
  type BroadcastDeliveryState,
  type BroadcastProblem,
  type BroadcastState,
  type BroadcastUpdate,
} from "@/lib/api"
import { saveDownload } from "@/lib/download"
import { keys } from "@/lib/keys"
import { setBroadcast } from "@/lib/live"
import { meKey, useSession } from "@/lib/session"

const ACTIVE: BroadcastState[] = ["preparing", "sending", "paused"]
export const FINISHED: BroadcastState[] = ["sent", "cancelled", "failed"]

export function isActive(b: Broadcast) {
  return ACTIVE.includes(b.state)
}

export function useBroadcasts(inboxId: string, states?: BroadcastState[], kind?: BroadcastKind) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: keys.broadcastPages(ws, inboxId, `${kind ?? ""}|${states?.join(",") ?? ""}`),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/broadcasts", {
          params: { query: { inbox_id: inboxId || undefined, kind, state: states, cursor: pageParam, limit: 100 } },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
  })
}

const STARTED: BroadcastState[] = ["sending", "active", "paused", ...FINISHED]
const CLICKS_KEPT = 400 * 86_400_000

export function useClickSources(inboxId: string, enabled: boolean) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.broadcasts(ws), "click-sources", inboxId],
    queryFn: async () => {
      const out: { id: string; name: string; tracked: boolean }[] = []
      let cursor: string | undefined
      do {
        const page = await unwrap(
          api.GET("/v1/broadcasts", { params: { query: { inbox_id: inboxId, state: STARTED, cursor, limit: 100 } } })
        )
        for (const b of page.items)
          if (b.started_at && (!b.finished_at || Date.parse(b.finished_at) > Date.now() - CLICKS_KEPT))
            out.push({ id: b.id, name: b.name, tracked: b.click_tracking })
        cursor = page.next_cursor
      } while (cursor)
      return out
    },
    enabled,
    staleTime: 60_000,
  })
}

export function useBroadcast(id: string | undefined) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.broadcast(ws, id ?? ""),
    queryFn: () => unwrap(api.GET("/v1/broadcasts/{broadcastId}", { params: { path: { broadcastId: id! } } })),
    enabled: !!id,
    retry: (n, err) => !(err instanceof ApiError && err.status < 500) && n < 2,
  })
}

function useSet() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return (b: Broadcast) => setBroadcast(qc, ws, b)
}

export function useCreateBroadcast() {
  const set = useSet()
  return useMutation({
    mutationFn: (body: {
      inbox_id: string
      name: string
      channel_id?: string
      subject?: string
      design_id?: string
      kind?: BroadcastKind
      trigger?: BroadcastTriggerInput
      audience?: BroadcastAudienceInput
    }) => unwrap(api.POST("/v1/broadcasts", { body })),
    onSuccess: set,
  })
}

function oneAtATime(id: string) {
  return { id: `broadcast-${id}` }
}

function savedAudiencesKey(ws: string, inboxId: string) {
  return [...keys.broadcasts(ws), "saved-audiences", inboxId] as const
}

export function useSavedAudiences(inboxId: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: savedAudiencesKey(ws, inboxId),
    queryFn: () =>
      unwrap(api.GET("/v1/broadcast-audiences", { params: { query: { inbox_id: inboxId } } })).then((r) => r.items),
  })
}

export function useSavedAudienceMutations(inboxId: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const onSuccess = () => qc.invalidateQueries({ queryKey: savedAudiencesKey(ws, inboxId) })
  const create = useMutation({
    mutationFn: (body: { inbox_id: string; name: string; audience: BroadcastAudienceInput }) =>
      unwrap(api.POST("/v1/broadcast-audiences", { body })),
    onSuccess,
  })
  const rename = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      unwrap(
        api.PATCH("/v1/broadcast-audiences/{audienceId}", { params: { path: { audienceId: id } }, body: { name } })
      ),
    onSuccess,
  })
  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE("/v1/broadcast-audiences/{audienceId}", { params: { path: { audienceId: id } } })),
    onSuccess,
  })
  return { create, rename, remove }
}

export function useUpdateBroadcast(id: string) {
  const set = useSet()
  return useMutation({
    scope: oneAtATime(id),
    mutationFn: (body: BroadcastUpdate) =>
      unwrap(api.PATCH("/v1/broadcasts/{broadcastId}", { params: { path: { broadcastId: id } }, body })),
    onSuccess: set,
  })
}

export function useDuplicateBroadcast(id: string) {
  const set = useSet()
  return useMutation({
    scope: oneAtATime(id),
    mutationFn: () =>
      unwrap(api.POST("/v1/broadcasts/{broadcastId}/duplicate", { params: { path: { broadcastId: id } }, body: {} })),
    onSuccess: set,
  })
}

export function useDeleteBroadcast() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE("/v1/broadcasts/{broadcastId}", { params: { path: { broadcastId: id } } })),
    onSuccess: (_, id) => {
      qc.removeQueries({ queryKey: keys.broadcast(ws, id) })
      void qc.invalidateQueries({ queryKey: [...keys.broadcasts(ws), "pages"] })
    },
  })
}

export function useBulkBroadcasts() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (body: BroadcastBulkChange) => unwrap(api.POST("/v1/broadcasts/bulk", { body })),
    onSuccess: (result) => {
      for (const id of result.succeeded) qc.removeQueries({ queryKey: keys.broadcast(ws, id) })
      void qc.invalidateQueries({ queryKey: [...keys.broadcasts(ws), "pages"] })
    },
  })
}

export function useAudienceCount(b: Broadcast, enabled: boolean) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.broadcastAudience(ws, b.id, JSON.stringify([b.audience, b.design_id, b.subject, b.updated_at])),
    queryFn: () =>
      unwrap(api.POST("/v1/broadcasts/{broadcastId}/audience", { params: { path: { broadcastId: b.id } } })),
    enabled: enabled && b.kind !== "triggered" && b.audience.list_ids.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}

export function useReview(b: Broadcast, enabled: boolean) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.broadcastReview(ws, b.id), b.updated_at],
    queryFn: () => unwrap(api.GET("/v1/broadcasts/{broadcastId}/review", { params: { path: { broadcastId: b.id } } })),
    enabled,
    placeholderData: keepPreviousData,
  })
}

export function useSendTest(id: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (body: { member_ids?: string[]; contact_id?: string; locale?: string }) =>
      unwrap(api.POST("/v1/broadcasts/{broadcastId}/test", { params: { path: { broadcastId: id } }, body })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.broadcast(ws, id) })
      void qc.invalidateQueries({ queryKey: keys.broadcastReview(ws, id) })
    },
  })
}

export function useSchedule(id: string) {
  const set = useSet()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (body: {
      send_at?: string
      send_at_local?: string
      confirm_recipients?: number
      confirm_service?: boolean
    }) => unwrap(api.POST("/v1/broadcasts/{broadcastId}/schedule", { params: { path: { broadcastId: id } }, body })),
    onSuccess: set,
    onError: () => {
      void qc.invalidateQueries({ queryKey: keys.broadcast(ws, id) })
      void qc.invalidateQueries({ queryKey: keys.broadcastReview(ws, id) })
      void qc.invalidateQueries({ queryKey: [...keys.broadcasts(ws), "audience", id] })
    },
  })
}

export function problemOf(err: unknown): BroadcastProblem | undefined {
  return err instanceof ApiError ? (err.body as BroadcastProblem | undefined) : undefined
}

export type BroadcastAction = "unschedule" | "pause" | "resume" | "cancel"

export function useBroadcastAction(id: string) {
  const set = useSet()
  return useMutation({
    mutationFn: (action: BroadcastAction) => {
      const params = { params: { path: { broadcastId: id } } }
      switch (action) {
        case "unschedule":
          return unwrap(api.POST("/v1/broadcasts/{broadcastId}/unschedule", params))
        case "pause":
          return unwrap(api.POST("/v1/broadcasts/{broadcastId}/pause", params))
        case "resume":
          return unwrap(api.POST("/v1/broadcasts/{broadcastId}/resume", params))
        case "cancel":
          return unwrap(api.POST("/v1/broadcasts/{broadcastId}/cancel", params))
      }
    },
    onSuccess: set,
  })
}

export function useReport(id: string, enabled = true, locale = "") {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: locale ? [...keys.broadcastReport(ws, id), locale] : keys.broadcastReport(ws, id),
    queryFn: () =>
      unwrap(
        api.GET("/v1/broadcasts/{broadcastId}/report", {
          params: { path: { broadcastId: id }, query: { locale: locale || undefined } },
        })
      ),
    enabled,
    placeholderData: keepPreviousData,
  })
}

type Deliveries = [id: string, state: BroadcastDeliveryState | "", q: string, replied: boolean, locale?: string]

function deliveryFilters(...[, state, q, replied, locale]: Deliveries) {
  return {
    state: state || undefined,
    q: q || undefined,
    replied: replied || undefined,
    locale: locale || undefined,
  }
}

export function downloadRecipients(...of: Deliveries) {
  return saveDownload(
    api.GET("/v1/broadcasts/{broadcastId}/deliveries/export", {
      params: { path: { broadcastId: of[0] }, query: deliveryFilters(...of) },
      parseAs: "blob",
    }),
    "broadcast-recipients.csv"
  )
}

export function useDeliveries(...of: Deliveries) {
  const [id, state, q, replied, locale = ""] = of
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: keys.broadcastDeliveries(ws, id, state, q, replied, locale),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/broadcasts/{broadcastId}/deliveries", {
          params: {
            path: { broadcastId: id },
            query: { ...deliveryFilters(...of), cursor: pageParam, limit: 50 },
          },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
    placeholderData: keepPreviousData,
  })
}

export function useRequestApproval() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (body: { website: string; sender_description: string; consent_description: string }) =>
      unwrap(api.POST("/v1/workspace/broadcast-approval", { body })),
    onSuccess: (w) => {
      qc.setQueryData(keys.workspace(ws), w)
      void qc.invalidateQueries({ queryKey: meKey })
    },
  })
}

export function useEnrollments(id: string, state: TriggeredEnrollmentState) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: keys.broadcastEnrollments(ws, id, state),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/broadcasts/{broadcastId}/enrollments", {
          params: { path: { broadcastId: id }, query: { state, cursor: pageParam, limit: 50 } },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
    placeholderData: keepPreviousData,
  })
}

export function useRemoveEnrollment(id: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (contactId: string) =>
      unwrap(
        api.DELETE("/v1/broadcasts/{broadcastId}/enrollments/{contactId}", {
          params: { path: { broadcastId: id, contactId } },
        })
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [...keys.broadcasts(ws), "enrollments", id] })
      void qc.invalidateQueries({ queryKey: keys.broadcast(ws, id) })
    },
  })
}

export function useBroadcastActivity(b: Broadcast) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: keys.broadcastActivity(ws, b.id, b.updated_at),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/broadcasts/{broadcastId}/activity", {
          params: { path: { broadcastId: b.id }, query: { cursor: pageParam, limit: 50 } },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
    placeholderData: keepPreviousData,
  })
}

export function useBroadcastComment(id: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const stale = () => void qc.invalidateQueries({ queryKey: [...keys.broadcasts(ws), "activity", id] })
  return {
    add: useMutation({
      mutationFn: (body: string) =>
        unwrap(
          api.POST("/v1/broadcasts/{broadcastId}/comments", { params: { path: { broadcastId: id } }, body: { body } })
        ),
      onSettled: stale,
    }),
    remove: useMutation({
      mutationFn: (activityId: string) =>
        unwrap(
          api.DELETE("/v1/broadcasts/{broadcastId}/comments/{activityId}", {
            params: { path: { broadcastId: id, activityId } },
          })
        ),
      onSettled: stale,
    }),
  }
}
