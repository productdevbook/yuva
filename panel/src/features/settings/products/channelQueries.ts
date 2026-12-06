import { useMutation, useQueryClient } from "@tanstack/react-query"

import {
  api,
  ApiError,
  unwrap,
  type AppChannelInput,
  type Channel,
  type ChannelAttachmentsInput,
  type ChatChannelInput,
  type EmailChannelInput,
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
