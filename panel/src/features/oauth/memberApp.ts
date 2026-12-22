import { API_KEY_SCOPES, OPT_IN_SCOPES } from "@/features/settings/connections/apiText"
import type { ApiKeyScope, OAuthRequest } from "@/lib/api"

export function offeredBy(req: OAuthRequest, workspaceId: string) {
  const workspace = req.workspaces.find((w) => w.workspace_id === workspaceId)
  return API_KEY_SCOPES.filter((s) => workspace?.scopes.includes(s))
}

export function defaultScopes(req: OAuthRequest, offered: ApiKeyScope[]) {
  const asked = req.requested_scopes
  return offered.filter((s) => (asked ? asked.includes(s) : !OPT_IN_SCOPES.includes(s)))
}

export function yuvaApp(req: OAuthRequest) {
  return req.client.client_id === "yuva_client_ios" || req.client.client_id === "yuva_client_android"
}

export function memberAppScopes(req: OAuthRequest, workspaceId: string) {
  if (yuvaApp(req)) return req.workspaces.find((w) => w.workspace_id === workspaceId)?.scopes ?? []
  return defaultScopes(req, offeredBy(req, workspaceId))
}
