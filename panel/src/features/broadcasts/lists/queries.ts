import { useMutation, useQuery } from "@tanstack/react-query"

import { useRefreshList, useSetList } from "@/features/broadcasts/listQueries"
import {
  api,
  ApiError,
  unwrap,
  type Channel,
  type MailingList,
  type MailingListCreate,
  type MailingListUpdate,
  type SubscriptionCreate,
} from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function canSend(c: Channel) {
  return c.kind === "email" && !!c.email?.smtp
}

export function nameTaken(error: unknown) {
  return error instanceof ApiError && error.code === "name_taken"
}

export function useCreateList() {
  const setList = useSetList()
  return useMutation({
    mutationFn: (body: MailingListCreate) => unwrap(api.POST("/v1/lists", { body })),
    onSuccess: setList,
  })
}

export function usePatchList(list: MailingList) {
  const setList = useSetList()
  return useMutation({
    mutationFn: (body: MailingListUpdate) =>
      unwrap(api.PATCH("/v1/lists/{listId}", { params: { path: { listId: list.id } }, body })),
    onSuccess: setList,
  })
}

export function useAddSubscriber(listId: string) {
  const refresh = useRefreshList(listId)
  return useMutation({
    mutationFn: (body: SubscriptionCreate) =>
      unwrap(api.POST("/v1/lists/{listId}/subscriptions", { params: { path: { listId } }, body })),
    onSuccess: () => refresh(),
  })
}

export function useSubscriptionActions(listId: string, subscriptionId: string) {
  const refresh = useRefreshList(listId)
  const path = { params: { path: { listId, subscriptionId } } }
  const onSuccess = () => refresh()
  return {
    resend: useMutation({
      mutationFn: () => unwrap(api.POST("/v1/lists/{listId}/subscriptions/{subscriptionId}/confirmation", path)),
      onSuccess,
    }),
    unsubscribe: useMutation({
      mutationFn: () =>
        unwrap(
          api.PATCH("/v1/lists/{listId}/subscriptions/{subscriptionId}", { ...path, body: { state: "unsubscribed" } })
        ),
      onSuccess,
    }),
    remove: useMutation({
      mutationFn: () => unwrap(api.DELETE("/v1/lists/{listId}/subscriptions/{subscriptionId}", path)),
      onSuccess,
    }),
  }
}

export function useComponentNames(list: MailingList) {
  const { workspaceId: ws } = useSession()
  const pageId = list.kind === "status" ? (list.status_page_id ?? "") : ""
  const { data } = useQuery({
    enabled: !!pageId,
    queryKey: keys.statusComponents(ws, pageId),
    queryFn: () =>
      unwrap(api.GET("/v1/status-pages/{pageId}/components", { params: { path: { pageId } } })).then((r) => r.items),
  })
  return list.kind === "status" ? new Map((data ?? []).map((c) => [c.id, c.name])) : undefined
}
