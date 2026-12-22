import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { api, unwrap, type MailboxOnLeave, type MemberApp, type ReaderAccount } from "@/lib/api"
import { keys } from "@/lib/keys"
import { meKey } from "@/lib/session"

const root = ["account"] as const

export const accountKeys = {
  root,
  account: [...root, "me"] as const,
  discussions: [...root, "discussions"] as const,
  following: [...root, "following"] as const,
  notifications: (unread: boolean) => [...root, "notifications", unread] as const,
}

export function threadOnPage(page: string, id: string) {
  return `${page}#yuva-discussion-${id}`
}

export function useReaderAccount(enabled = true) {
  return useQuery({
    queryKey: accountKeys.account,
    queryFn: () => unwrap(api.GET("/v1/account")),
    enabled,
  })
}

export function useUpdateReaderAccount() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { name?: string; email_notifications?: boolean }) => unwrap(api.PATCH("/v1/account", { body })),
    onSuccess: (data: ReaderAccount) => {
      qc.setQueryData(accountKeys.account, data)
      void qc.invalidateQueries({ queryKey: ["me"] })
    },
  })
}

export function useReaderDiscussions(kind: "discussions" | "following") {
  return useInfiniteQuery({
    queryKey: accountKeys[kind],
    queryFn: ({ pageParam }) =>
      unwrap(
        kind === "discussions"
          ? api.GET("/v1/account/discussions", { params: { query: { cursor: pageParam, limit: 50 } } })
          : api.GET("/v1/account/following", { params: { query: { cursor: pageParam, limit: 50 } } })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
  })
}

export function useUnfollow() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE("/v1/account/following/{discussionId}", { params: { path: { discussionId: id } } })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: accountKeys.following })
      void qc.invalidateQueries({ queryKey: accountKeys.discussions })
    },
  })
}

export function useReaderNotifications(unread: boolean) {
  return useInfiniteQuery({
    queryKey: accountKeys.notifications(unread),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/account/notifications", {
          params: { query: { unread: unread || undefined, cursor: pageParam, limit: 50 } },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
  })
}

export function useMarkNotificationsRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (ids?: string[]) => unwrap(api.POST("/v1/account/notifications/read", { body: ids ? { ids } : {} })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: [...root, "notifications"] }),
  })
}

export const invitesKey = ["me", "invites"] as const

export function useMyInvites() {
  return useQuery({
    queryKey: invitesKey,
    queryFn: () => unwrap(api.GET("/v1/me/invites")).then((r) => r.items),
  })
}

export function useAnswerInvite() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, accept }: { id: string; accept: boolean }) => {
      const path = { params: { path: { inviteId: id } } }
      if (accept) qc.setQueryData(meKey, await unwrap(api.POST("/v1/me/invites/{inviteId}/accept", path)))
      else await unwrap(api.POST("/v1/me/invites/{inviteId}/decline", path))
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: invitesKey }),
  })
}

export function useLeaveWorkspace() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ ws, mailboxes }: { ws: string; mailboxes?: MailboxOnLeave[] }) =>
      unwrap(
        api.DELETE("/v1/me/memberships/{workspaceId}", {
          params: { path: { workspaceId: ws } },
          body: mailboxes ? { mailboxes } : undefined,
        })
      ),
    onSuccess: () => void qc.invalidateQueries({ queryKey: meKey }),
  })
}

export function useMyApps() {
  return useQuery({
    queryKey: keys.myApps,
    queryFn: () => unwrap(api.GET("/v1/me/apps")).then((r) => r.items),
    refetchOnWindowFocus: "always",
  })
}

export function useSignOutApp() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (app: MemberApp) =>
      unwrap(api.DELETE("/v1/me/apps/{grantId}", { params: { path: { grantId: app.id } } })),
    onSettled: (_, __, app) => {
      void qc.invalidateQueries({ queryKey: keys.myApps })
      void qc.invalidateQueries({ queryKey: keys.oauthGrants(app.workspace_id) })
    },
  })
}

export function useEndSession() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE("/v1/me/sessions/{sessionId}", { params: { path: { sessionId: id } } })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.sessions }),
  })
}
