import { Trans, useLingui } from "@lingui/react/macro"
import { SmartphoneIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { AuthLayout, Pair } from "@/features/auth/AuthLayout"
import { ConsentFooter, Leaving, ValidFor } from "@/features/oauth/ConsentParts"
import { memberAppScopes, yuvaApp } from "@/features/oauth/memberApp"
import { useAnswer } from "@/features/oauth/useAnswer"
import { useApiText } from "@/features/settings/connections/apiText"
import { PickField } from "@/features/settings/inputs"
import { ApiError, type OAuthRequest } from "@/lib/api"
import { useEnumText } from "@/lib/enums"

export function MemberAppConsent({ req, email, ended }: { req: OAuthRequest; email: string; ended: React.ReactNode }) {
  const { t } = useLingui()
  const text = useEnumText()
  const apiText = useApiText()
  const { approve, deny, error, busy, leaving } = useAnswer(req)
  const [workspaceId, setWorkspaceId] = useState(req.workspace_id ?? req.workspaces[0]?.workspace_id ?? "")
  const scopes = memberAppScopes(req, workspaceId)
  const ours = yuvaApp(req)
  const clientName = req.client.name
  const device = req.device_name
  if (error instanceof ApiError && error.status === 404) return ended
  if (leaving) return <Leaving title={<Trans>Returning you to the app…</Trans>} />
  const none = req.workspaces.length === 0
  const granted = scopes.map((s) => apiText.scope[s]).join(", ")
  return (
    <AuthLayout
      wide
      context={window.location.host}
      icon={
        <Pair
          from={
            <span className="grid size-10 place-items-center rounded-lg bg-foreground text-background">
              <SmartphoneIcon className="size-5" />
            </span>
          }
        />
      }
      title={ours ? <Trans>Sign in to the Yuva app</Trans> : <Trans>Sign in to {clientName}</Trans>}
      description={
        <Trans>
          The app works as you, <span className="font-medium break-words text-foreground">{email}</span>, with your role
          and your products.
        </Trans>
      }
      actions={
        <>
          {none ? <span className="me-auto" /> : <ValidFor until={req.expires_at} />}
          <Button type="button" variant="outline" disabled={busy} onClick={() => deny.mutate()}>
            <Trans>Deny</Trans>
          </Button>
          {!none && (
            <Button type="submit" form="consent" disabled={busy || scopes.length === 0}>
              {approve.isPending && <Spinner data-icon="inline-start" />}
              <Trans>Sign in</Trans>
            </Button>
          )}
        </>
      }
      footer={
        <ConsentFooter>
          <Trans>You can sign the app out at any time in Settings, under Profile.</Trans>
        </ConsentFooter>
      }
    >
      <form
        id="consent"
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (scopes.length > 0 && !busy) approve.mutate({ workspace_id: workspaceId, scopes, drafts_only: false })
        }}
      >
        <p className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/5 px-3 py-2.5 text-sm">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warn" />
          <span className="min-w-0 break-words">
            <Trans>
              Continue only if you just started this sign-in on this device. If you did not, deny it: another app may be
              posing as this one.
            </Trans>
          </span>
        </p>
        <div className="rounded-lg bg-band p-3">
          <Facts
            rows={[
              [
                t`Device`,
                <span key="device" className="font-medium">
                  {device}
                </span>,
              ],
              [
                t`Access`,
                req.resource === "mcp" ? (
                  <span key="access" className="flex flex-col gap-1">
                    <span>{t`MCP only: the assistant tools of this workspace.`}</span>
                    <span>{granted}</span>
                  </span>
                ) : (
                  <span key="access" className="flex flex-col gap-1">
                    <span>
                      {ours
                        ? t`Read and answer conversations, write notes and edit contacts. It can also remove message content and, for owners and admins, delete contacts. It cannot change workspace settings.`
                        : granted}
                    </span>
                    <span>{t`It can always see and change your name, photo, language, time zone, availability and notifications, and see your workspaces, signatures, sending addresses and signed-in apps.`}</span>
                    {ours && <span>{t`It can also sign out your other signed-in apps.`}</span>}
                  </span>
                ),
              ],
            ]}
          />
        </div>
        {none ? (
          <p className="text-sm text-muted-foreground">
            <Trans>You are not a member of any workspace, so there is nothing to connect.</Trans>
          </p>
        ) : (
          <PickField
            id="consent-workspace"
            label={<Trans>Workspace</Trans>}
            value={workspaceId}
            options={req.workspaces.map((w) => [w.workspace_id, `${w.name} (${text.role[w.role]})`] as const)}
            onChange={setWorkspaceId}
          />
        )}
        {!none && scopes.length === 0 && (
          <p className="text-sm text-muted-foreground">
            <Trans>Your role in this workspace cannot give any of the access this app asks for.</Trans>
          </p>
        )}
        <ErrorAlert error={error} />
      </form>
    </AuthLayout>
  )
}
