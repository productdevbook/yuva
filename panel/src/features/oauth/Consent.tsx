import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
import { useLocation, useNavigate } from "react-router"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { AuthLayout } from "@/features/auth/AuthLayout"
import { API_KEY_SCOPES, OPT_IN_SCOPES, useApiText } from "@/features/settings/connections/apiText"
import { ManyField, PickField } from "@/features/settings/inputs"
import { Note } from "@/features/settings/Note"
import { api, ApiError, unwrap, type ApiKeyScope, type OAuthRequest } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { signInPath } from "@/lib/next"
import { useSignOut } from "@/lib/session"

function offeredBy(req: OAuthRequest, workspaceId: string) {
  const workspace = req.workspaces.find((w) => w.workspace_id === workspaceId)
  return API_KEY_SCOPES.filter((s) => workspace?.scopes.includes(s))
}

function defaultScopes(req: OAuthRequest, offered: ApiKeyScope[]) {
  const asked = req.requested_scopes
  return offered.filter((s) => (asked ? asked.includes(s) : !OPT_IN_SCOPES.includes(s)))
}

export function Consent({ req, email, ended }: { req: OAuthRequest; email: string; ended: React.ReactNode }) {
  const { t } = useLingui()
  const text = useEnumText()
  const apiText = useApiText()
  const signOut = useSignOut()
  const navigate = useNavigate()
  const location = useLocation()
  const [workspaceId, setWorkspaceId] = useState(req.workspaces[0]?.workspace_id ?? "")
  const workspace = req.workspaces.find((w) => w.workspace_id === workspaceId)
  const offered = offeredBy(req, workspaceId)
  const [scopes, setScopes] = useState(() => defaultScopes(req, offered))
  const mayAsk = offered.some((s) => s === "messages:write" || s === "drafts:send")
  const unavailable = (req.requested_scopes ?? []).filter((s) => !offered.includes(s as ApiKeyScope)).join(", ")
  const clientName = req.client.name
  const host = req.redirect_host
  const path = { oauthRequestId: req.id }
  const onSuccess = (r: { redirect_url: string }) => window.location.assign(r.redirect_url)
  const approve = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/v1/oauth/requests/{oauthRequestId}/approve", {
          params: { path },
          body: { workspace_id: workspaceId, scopes },
        })
      ),
    onSuccess,
  })
  const deny = useMutation({
    mutationFn: () => unwrap(api.POST("/v1/oauth/requests/{oauthRequestId}/deny", { params: { path } })),
    onSuccess,
  })
  const error = approve.error ?? deny.error
  if (error instanceof ApiError && error.status === 404) return ended
  const leaving = approve.isSuccess || deny.isSuccess
  const busy = approve.isPending || deny.isPending || leaving
  const switchAccount = async () => {
    await signOut()
    void navigate(signInPath(location.pathname, location.search), { replace: true })
  }
  return (
    <AuthLayout
      title={<Trans>Connect {clientName} to Yuva?</Trans>}
      description={
        <Trans>
          It will act as you, <span className="font-medium break-words text-foreground">{email}</span>, with only the
          access you allow below.
        </Trans>
      }
      footer={
        <>
          <span className="text-sm text-muted-foreground">
            <Trans>You can disconnect it at any time in Settings, under Connected apps.</Trans>
          </span>
          <Button variant="ghost" onClick={() => void switchAccount()}>
            <Trans>Use another account</Trans>
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          approve.mutate()
        }}
      >
        <Note title={clientName}>
          <Trans>This is the name the app gives itself. Yuva has not verified it.</Trans>
          {req.client.client_uri && (
            <a href={req.client.client_uri} target="_blank" rel="noreferrer noopener" className="break-all">
              {req.client.client_uri}
            </a>
          )}
        </Note>
        <Facts
          rows={[
            [t`Returns you to`, <code key="host">{host}</code>],
            [
              t`Access`,
              req.resource === "mcp"
                ? t`MCP only: the assistant tools of this workspace.`
                : t`The full API: MCP, the REST API and live updates, like a member app.`,
            ],
            ...(workspace && mayAsk
              ? [
                  [
                    t`Messages to customers`,
                    workspace.may_send
                      ? t`It can send e-mails and chat replies to customers as you, without review.`
                      : t`It can write drafts only. A member reviews and sends them; this workspace does not let assistants send.`,
                  ] as [string, string],
                ]
              : []),
          ]}
        />
        {req.workspaces.length === 0 ? (
          <Note>
            <Trans>You are not a member of any workspace, so there is nothing to connect.</Trans>
          </Note>
        ) : (
          <FieldGroup>
            <PickField
              id="consent-workspace"
              label={<Trans>Workspace</Trans>}
              value={workspaceId}
              options={req.workspaces.map((w) => [w.workspace_id, `${w.name} (${text.role[w.role]})`] as const)}
              onChange={(id) => {
                setWorkspaceId(id)
                setScopes(defaultScopes(req, offeredBy(req, id)))
              }}
            />
            {offered.length === 0 ? (
              <Note>
                <Trans>Your role in this workspace cannot give any of the access this app asks for.</Trans>
              </Note>
            ) : (
              <ManyField
                list
                id="consent-scopes"
                label={<Trans>Allow it to</Trans>}
                error={scopes.length === 0 && <Trans>Pick at least one.</Trans>}
                hint={
                  unavailable && (
                    <>
                      <Trans>It also asked for access your role here cannot give:</Trans> {unavailable}
                    </>
                  )
                }
                value={scopes}
                options={offered.map((s) => [s, apiText.scope[s]] as const)}
                onChange={setScopes}
              />
            )}
          </FieldGroup>
        )}
        <ErrorAlert error={error} />
        <Button type="submit" disabled={busy || !workspace || scopes.length === 0}>
          <Trans>Allow</Trans>
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => deny.mutate()}>
          <Trans>Deny</Trans>
        </Button>
        {leaving && (
          <p role="status" className="text-sm text-muted-foreground">
            <Trans>Returning you to {host}…</Trans>
          </p>
        )}
      </form>
    </AuthLayout>
  )
}
