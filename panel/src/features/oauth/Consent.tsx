import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { ClockIcon, InfoIcon, TerminalIcon } from "lucide-react"
import { useState } from "react"
import { useRoute } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { AuthLayout, Pair } from "@/features/auth/AuthLayout"
import { DraftPreview } from "@/features/oauth/DraftPreview"
import { isManagerScope, ProductScope } from "@/features/oauth/ProductScope"
import { ScopeList } from "@/features/oauth/ScopeList"
import { API_KEY_SCOPES, OPT_IN_SCOPES } from "@/features/settings/connections/apiText"
import { PickField } from "@/features/settings/inputs"
import { api, ApiError, unwrap, type ApiKeyScope, type OAuthRequest } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { signInPath } from "@/lib/next"
import { useSignOut } from "@/lib/session"
import { useNow } from "@/hooks/use-now"
import { useQueryString } from "@/hooks/use-query"
import { useReplace } from "@/hooks/use-replace"

function offeredBy(req: OAuthRequest, workspaceId: string) {
  const workspace = req.workspaces.find((w) => w.workspace_id === workspaceId)
  return API_KEY_SCOPES.filter((s) => workspace?.scopes.includes(s))
}

function defaultScopes(req: OAuthRequest, offered: ApiKeyScope[]) {
  const asked = req.requested_scopes
  return offered.filter((s) => (asked ? asked.includes(s) : !OPT_IN_SCOPES.includes(s)))
}

function Leaving({ host }: { host: string }) {
  return (
    <AuthLayout
      context={window.location.host}
      icon={<Spinner className="size-6 text-primary" />}
      title={<Trans>Returning you to {host}…</Trans>}
      description={<Trans>You can close this tab and go back to the app.</Trans>}
    />
  )
}

export function Consent({ req, email, ended }: { req: OAuthRequest; email: string; ended: React.ReactNode }) {
  const { t } = useLingui()
  const text = useEnumText()
  const signOut = useSignOut()
  const replace = useReplace()
  const here = signInPath(useRoute().path, useQueryString())
  const now = useNow(30_000)
  const [workspaceId, setWorkspaceId] = useState(req.workspaces[0]?.workspace_id ?? "")
  const workspace = req.workspaces.find((w) => w.workspace_id === workspaceId)
  const offered = offeredBy(req, workspaceId)
  const asked = defaultScopes(req, offered)
  const [scopes, setScopes] = useState(() => asked)
  const [draftsOnly, setDraftsOnly] = useState(false)
  const [only, setOnly] = useState<string[] | null>(null)
  const manager = asked.some(isManagerScope)
  const limited = only !== null && !manager
  const granted = limited ? scopes.filter((s) => !isManagerScope(s)) : scopes
  const mayAsk = offered.some((s) => s === "messages:write" || s === "drafts:send")
  const maySend = !!workspace?.may_send && !draftsOnly
  const unavailable = (req.requested_scopes ?? []).filter((s) => !offered.includes(s as ApiKeyScope)).join(", ")
  const clientName = req.client.name
  const host = req.redirect_host
  const path = { oauthRequestId: req.id }
  const minutes = Math.max(0, Math.ceil((Date.parse(req.expires_at) - now) / 60_000))
  const onSuccess = (r: { redirect_url: string }) => window.location.assign(r.redirect_url)
  const approve = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/v1/oauth/requests/{oauthRequestId}/approve", {
          params: { path },
          body: {
            workspace_id: workspaceId,
            scopes: granted,
            drafts_only: draftsOnly,
            ...(limited ? { inbox_ids: only } : {}),
          },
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
  if (leaving) return <Leaving host={host} />
  const busy = approve.isPending || deny.isPending
  const switchAccount = async () => {
    await signOut()
    void replace(here)
  }
  const denyButton = (
    <Button type="button" variant="outline" disabled={busy} onClick={() => deny.mutate()}>
      <Trans>Deny</Trans>
    </Button>
  )
  return (
    <AuthLayout
      wide
      context={window.location.host}
      icon={
        <Pair
          from={
            <span className="grid size-10 place-items-center rounded-lg bg-foreground text-background">
              <TerminalIcon className="size-5" />
            </span>
          }
        />
      }
      title={<Trans>Connect {clientName} to Yuva?</Trans>}
      description={
        <Trans>
          It will act as you, <span className="font-medium break-words text-foreground">{email}</span>, with only the
          access you allow below.
        </Trans>
      }
      band={workspace && mayAsk && !maySend && <DraftPreview client={clientName} />}
      actions={
        req.workspaces.length > 0 && (
          <>
            <span className="me-auto flex items-center gap-1.5 text-sm text-muted-foreground">
              <ClockIcon className="size-4 shrink-0" />
              <Plural
                value={minutes}
                one="This request is valid # more minute."
                other="This request is valid # more minutes."
              />
            </span>
            {denyButton}
            <Button
              type="submit"
              form="consent"
              disabled={
                busy || !workspace || granted.length === 0 || offered.length === 0 || (limited && only.length === 0)
              }
            >
              {approve.isPending && <Spinner data-icon="inline-start" />}
              <Trans>Allow</Trans>
            </Button>
          </>
        )
      }
      footer={
        <>
          <span className="text-muted-foreground">
            <Trans>You can disconnect it at any time in Settings, under Connected apps.</Trans>
          </span>
          <Button variant="ghost" onClick={() => void switchAccount()}>
            <Trans>Use another account</Trans>
          </Button>
        </>
      }
    >
      <form
        id="consent"
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (granted.length > 0 && workspace && !(limited && only.length === 0)) approve.mutate()
        }}
      >
        <p className="flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm text-muted-foreground">
          <InfoIcon className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 break-words">
            <span className="font-medium text-foreground">{clientName}</span> ·{" "}
            <Trans>This is the name the app gives itself. Yuva has not verified it.</Trans>
            {req.client.client_uri && (
              <>
                {" "}
                <a
                  href={req.client.client_uri}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="break-all underline"
                >
                  {req.client.client_uri}
                </a>
              </>
            )}
          </span>
        </p>
        <div className="rounded-lg bg-band p-3">
          <Facts
            rows={[
              [
                t`Returns you to`,
                <code key="host" className="rounded-sm bg-background px-1.5 py-0.5 text-xs">
                  {host}
                </code>,
              ],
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
                      maySend
                        ? t`It can send e-mails and chat replies to customers as you, without review.`
                        : workspace.may_send
                          ? t`It can write drafts only. You or your team review and send them.`
                          : t`It can write drafts only. A member reviews and sends them; this workspace does not let assistants send.`,
                    ] as [string, string],
                  ]
                : []),
            ]}
          />
          {workspace && mayAsk && workspace.may_send && (
            <Field orientation="horizontal" className="mt-3 items-start border-t pt-3">
              <Checkbox
                id="consent-drafts-only"
                checked={draftsOnly}
                onCheckedChange={(on) => setDraftsOnly(on === true)}
              />
              <span className="flex flex-col gap-0.5">
                <FieldLabel htmlFor="consent-drafts-only">
                  <Trans>This connection only writes drafts</Trans>
                </FieldLabel>
                <span className="text-sm text-muted-foreground">
                  <Trans>Its sending tools stay off; you or your team send what {clientName} writes.</Trans>
                </span>
              </span>
            </Field>
          )}
        </div>
        {req.workspaces.length === 0 ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              <Trans>You are not a member of any workspace, so there is nothing to connect.</Trans>
            </p>
            {denyButton}
          </div>
        ) : (
          <>
            <PickField
              id="consent-workspace"
              label={<Trans>Workspace</Trans>}
              value={workspaceId}
              options={req.workspaces.map((w) => [w.workspace_id, `${w.name} (${text.role[w.role]})`] as const)}
              onChange={(id) => {
                setWorkspaceId(id)
                setDraftsOnly(false)
                setOnly(null)
                setScopes(defaultScopes(req, offeredBy(req, id)))
              }}
            />
            {offered.length === 0 ? (
              <p className="flex items-start gap-2 rounded-lg border bg-band px-3 py-2.5 text-sm text-muted-foreground">
                <InfoIcon className="mt-0.5 size-4 shrink-0" />
                <Trans>Your role in this workspace cannot give any of the access this app asks for.</Trans>
              </p>
            ) : (
              <ProductScope inboxes={workspace?.inboxes ?? []} value={only} onChange={setOnly} manager={manager} />
            )}
            {offered.length > 0 && (
              <ScopeList
                key={workspaceId}
                asked={asked}
                more={offered.filter((s) => !asked.includes(s) && !(limited && isManagerScope(s)))}
                value={scopes}
                unavailable={unavailable}
                onChange={setScopes}
              />
            )}
          </>
        )}
        <ErrorAlert error={error} />
      </form>
    </AuthLayout>
  )
}
