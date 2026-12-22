import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
  api,
  ApiError,
  unwrap,
  type AppChannelInput,
  type Channel,
  type ChannelAttachmentsInput,
  type ChatChannelInput,
  type EmailChannelInput,
  type ProactiveMessage,
  type ProactiveMessageCreate,
  type ProactiveMessageUpdate,
} from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

type ChannelPatch = {
  name?: string
  attachments?: ChannelAttachmentsInput
  settings?: Record<string, unknown>
  email?: EmailChannelInput
  chat?: ChatChannelInput
  app?: AppChannelInput
}

export function useLatestChannel(channel: Channel) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return () => qc.getQueryData<Channel>(keys.channel(ws, channel.id)) ?? channel
}

export function usePatchChannel(channel: Channel) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (body: ChannelPatch) =>
      unwrap(api.PATCH("/v1/channels/{channelId}", { params: { path: { channelId: channel.id } }, body })),
    onSuccess: (saved) => {
      qc.setQueryData(keys.channel(ws, saved.id), saved)
      void qc.invalidateQueries({ queryKey: keys.channels(ws, channel.inbox_id) })
    },
  })
}

export function parseSettings(raw: string): Record<string, unknown> | null {
  if (raw.trim() === "") return {}
  try {
    const v = JSON.parse(raw)
    return v && typeof v === "object" && !Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

export function useChannelAction<V = void>(channel: Channel, run: (value: V) => Promise<Channel>) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: run,
    onSuccess: (saved) => {
      qc.setQueryData(keys.channel(ws, saved.id), saved)
      void qc.invalidateQueries({ queryKey: keys.channels(ws, saved.inbox_id) })
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === "email_verified")
        void qc.invalidateQueries({ queryKey: keys.channel(ws, channel.id) })
    },
  })
}

export function useProactiveMessages(channelId: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.proactiveMessages(ws, channelId),
    queryFn: () =>
      unwrap(api.GET("/v1/channels/{channelId}/proactive-messages", { params: { path: { channelId } } })).then(
        (r) => r.items
      ),
  })
}

type Proactive = ProactiveMessage[]

function useProactiveChange<V, R>(
  channelId: string,
  run: (value: V) => Promise<R>,
  {
    before,
    after,
  }: { before?: (list: Proactive, value: V) => Proactive; after?: (list: Proactive, saved: R) => Proactive }
) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const key = keys.proactiveMessages(ws, channelId)
  return useMutation({
    mutationKey: key,
    scope: { id: key.join(":") },
    mutationFn: run,
    onMutate: async (value) => {
      if (!before) return undefined
      await qc.cancelQueries({ queryKey: key })
      const old = qc.getQueryData<Proactive>(key)
      if (old) qc.setQueryData<Proactive>(key, before(old, value))
      return old
    },
    onSuccess: (saved) => {
      if (after) qc.setQueryData<Proactive>(key, (old) => old && after(old, saved))
    },
    onError: (_err, _value, old) => {
      if (old) qc.setQueryData<Proactive>(key, old)
    },
    onSettled: () => {
      if (qc.isMutating({ mutationKey: key }) === 1) void qc.invalidateQueries({ queryKey: key })
    },
  })
}

export function useSaveProactive(channelId: string) {
  return useProactiveChange(
    channelId,
    (v: { id: string; body: ProactiveMessageUpdate } | { id?: undefined; body: ProactiveMessageCreate }) =>
      v.id === undefined
        ? unwrap(
            api.POST("/v1/channels/{channelId}/proactive-messages", {
              params: { path: { channelId } },
              body: v.body,
            })
          )
        : unwrap(
            api.PATCH("/v1/channels/{channelId}/proactive-messages/{proactiveMessageId}", {
              params: { path: { channelId, proactiveMessageId: v.id } },
              body: v.body,
            })
          ),
    {
      after: (list, saved) =>
        list.some((m) => m.id === saved.id) ? list.map((m) => (m.id === saved.id ? saved : m)) : [...list, saved],
    }
  )
}

export function useSwitchProactive(channelId: string) {
  return useProactiveChange(
    channelId,
    (v: { id: string; enabled: boolean }) =>
      unwrap(
        api.PATCH("/v1/channels/{channelId}/proactive-messages/{proactiveMessageId}", {
          params: { path: { channelId, proactiveMessageId: v.id } },
          body: { enabled: v.enabled },
        })
      ),
    { before: (list, v) => list.map((m) => (m.id === v.id ? { ...m, enabled: v.enabled } : m)) }
  )
}

export function useOrderProactive(channelId: string) {
  return useProactiveChange(
    channelId,
    (ids: string[]) =>
      unwrap(
        api.PUT("/v1/channels/{channelId}/proactive-messages/order", { params: { path: { channelId } }, body: { ids } })
      ),
    { before: (list, ids) => list.toSorted((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)) }
  )
}

export function useDeleteProactive(channelId: string) {
  return useProactiveChange(
    channelId,
    (id: string) =>
      unwrap(
        api.DELETE("/v1/channels/{channelId}/proactive-messages/{proactiveMessageId}", {
          params: { path: { channelId, proactiveMessageId: id } },
        })
      ),
    { before: (list, id) => list.filter((m) => m.id !== id) }
  )
}
