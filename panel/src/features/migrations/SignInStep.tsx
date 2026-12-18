import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { AdminConsent, ReadsOnly } from "@/features/migrations/SignInNotes"
import { Guide, Ready } from "@/features/migrations/ConnectParts"
import { Frame } from "@/features/migrations/Frame"
import { useGuides, useMicrosoftAppSteps } from "@/features/migrations/guides"
import { FollowsNotice } from "@/features/migrations/parts"
import { Note } from "@/features/settings/Note"
import { useMigrationFolders, useMigrationStep, useStartSignIn } from "@/features/migrations/queries"
import { isSignInResult, useSignInResultText } from "@/features/migrations/signInResults"
import { isConnected } from "@/features/migrations/steps"
import { isPersonalMicrosoft } from "@/features/migrations/text"
import { TextField } from "@/features/settings/inputs"
import { useQueryParams } from "@/hooks/use-query"
import type { Migration, MigrationPreset } from "@/lib/api"

const SUBDOMAIN = /^[a-z0-9][a-z0-9-]{0,62}$/
const TENANT = /^[A-Za-z0-9][A-Za-z0-9.-]{0,252}$/
const ENTRA_APPS = "https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade"

function cleanSubdomain(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\.zendesk\.com$/, "")
}

export default function SignInStep({ m, preset }: { m: Migration; preset: MigrationPreset }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const params = useQueryParams()
  const guide = useGuides()[m.preset]
  const appSteps = useMicrosoftAppSteps()
  const resultText = useSignInResultText()
  const microsoft = m.preset === "microsoft"
  const zendesk = m.source === "zendesk"
  const team = !microsoft || preset.team_client === true
  const provider = microsoft ? "Microsoft" : preset.name
  const address = m.source_address
  const storedHost = m.credentials?.server.host ?? ""
  const [subdomain, setSubdomain] = useState(storedHost.endsWith(".zendesk.com") ? storedHost.split(".")[0]! : "")
  const [clientId, setClientId] = useState("")
  const [secret, setSecret] = useState("")
  const [tenant, setTenant] = useState("")
  const signIn = useStartSignIn(m.id)
  const resume = useMigrationStep(m.id, "resume")
  const reconnecting = m.state === "needs_attention"
  const connected = isConnected(m)
  const folders = useMigrationFolders(m.id, connected)
  const count = folders.data?.length ?? 0
  const fromUrl = params.get("result")
  const result = isSignInResult(fromUrl) ? fromUrl : m.sign_in_result
  const reconnected = reconnecting && fromUrl === "connected"
  const failed = result && result !== "connected" && result !== "admin_consented" ? result : undefined
  const shown =
    failed || (result === "admin_consented" && !connected)
      ? resultText(result!, provider, microsoft ? (team ? "team" : "server") : undefined)
      : undefined
  const sub = cleanSubdomain(subdomain)
  const tenantId = tenant.trim()
  const ready =
    !team ||
    (clientId.trim() !== "" &&
      secret.trim() !== "" &&
      (!preset.subdomain || SUBDOMAIN.test(sub)) &&
      (tenantId === "" || TENANT.test(tenantId)))
  const scopes = (preset.scopes ?? []).join(", ")
  const leaving = signIn.isPending || signIn.isSuccess

  const start = () =>
    signIn.mutate(
      team
        ? {
            client_id: clientId.trim(),
            client_secret: secret.trim(),
            ...(preset.subdomain ? { subdomain: sub } : {}),
            ...(microsoft && tenantId ? { tenant: tenantId } : {}),
          }
        : {},
      { onSuccess: (r) => window.location.assign(r.authorize_url) }
    )

  return (
    <Frame
      step="connect"
      m={m}
      title={
        microsoft && reconnecting ? (
          <Trans>Sign in again to {address}</Trans>
        ) : microsoft ? (
          <Trans>Connect {address}</Trans>
        ) : reconnecting ? (
          <Trans>Reconnect {provider}</Trans>
        ) : (
          <Trans>Connect {provider}</Trans>
        )
      }
      text={
        microsoft && reconnecting ? (
          <Trans>
            Microsoft stopped accepting Yuva's sign-in. Sign in with Microsoft again as {address}; the migration
            continues where it stopped.
          </Trans>
        ) : microsoft && team ? (
          <Trans>
            Outlook.com and Microsoft 365 accept no passwords. Register an app for Yuva in Microsoft Entra, then sign in
            with Microsoft as {address}: Yuva gets a token only for reading the mailbox over IMAP.
          </Trans>
        ) : microsoft ? (
          <Trans>
            Outlook.com and Microsoft 365 accept no passwords. Sign in with Microsoft as {address}: Yuva gets a token
            only for reading the mailbox over IMAP.
          </Trans>
        ) : reconnecting ? (
          <Trans>
            {provider} stopped accepting Yuva's sign-in. Sign in again to the same account; the migration continues
            where it stopped.
          </Trans>
        ) : (
          <Trans>
            Yuva signs in to {provider} with an OAuth client you create in your own account, and only reads.
          </Trans>
        )
      }
    >
      {!reconnecting && <FollowsNotice m={m} />}
      {reconnecting && m.state_reason && !reconnected && <Note danger>{m.state_reason}</Note>}
      {shown && (
        <Note danger={!!failed} title={shown.title}>
          {shown.text}
          {failed === "admin_consent_required" && m.admin_consent_url && (
            <AdminConsent url={m.admin_consent_url} address={address} />
          )}
        </Note>
      )}
      {connected && (
        <Ready
          m={m}
          title={
            <>
              {microsoft ? <Trans>Connected to {address}</Trans> : <Trans>Connected to {provider}</Trans>}
              {folders.data && (
                <>
                  {" · "}
                  {microsoft ? (
                    <Plural value={count} one="# folder" other="# folders" />
                  ) : zendesk ? (
                    <Plural value={count} one="# brand" other="# brands" />
                  ) : (
                    <Plural value={count} one="# mailbox" other="# mailboxes" />
                  )}
                </>
              )}
            </>
          }
        />
      )}
      {reconnected && (
        <Note title={<Trans>Signed in to {provider} again</Trans>}>
          <ErrorAlert error={resume.error} />
          {m.actions.includes("resume") && (
            <Button
              disabled={resume.isPending}
              onClick={() => resume.mutate(undefined, { onSuccess: (next) => void navigate(`/migrations/${next.id}`) })}
            >
              <Trans>Continue the migration</Trans>
            </Button>
          )}
        </Note>
      )}
      {team && (
        <Guide
          title={
            microsoft ? (
              <Trans>Register an app in Microsoft Entra</Trans>
            ) : zendesk ? (
              <Trans>Create an OAuth client in Zendesk</Trans>
            ) : (
              <Trans>Create an app in Help Scout</Trans>
            )
          }
          steps={microsoft ? appSteps(isPersonalMicrosoft(address)) : guide.steps}
          link={microsoft ? ENTRA_APPS : guide.link}
          linkLabel={microsoft ? t`Open App registrations` : guide.linkLabel}
          preset={preset}
        >
          {preset.redirect_url && (
            <div className="flex flex-col gap-2 text-sm">
              <span className="font-medium">
                <Trans>Redirect URL</Trans>
              </span>
              <CopyText value={preset.redirect_url} />
            </div>
          )}
        </Guide>
      )}
      {m.actions.includes("sign_in") && (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (ready) start()
          }}
        >
          {connected && (
            <p className="text-sm text-muted-foreground">
              {microsoft ? (
                <Trans>Sign in again only to change the app or the account's access.</Trans>
              ) : (
                <Trans>Sign in again only to change the client or the account's access.</Trans>
              )}
            </p>
          )}
          <FieldGroup>
            {preset.subdomain && (
              <TextField
                id="migration-subdomain"
                label={<Trans>Subdomain</Trans>}
                placeholder="acme"
                autoComplete="off"
                spellCheck={false}
                value={subdomain}
                aria-invalid={subdomain !== "" && !SUBDOMAIN.test(sub)}
                onChange={setSubdomain}
                hint=".zendesk.com"
              />
            )}
            {team && (
              <>
                <TextField
                  id="migration-client-id"
                  label={
                    microsoft ? (
                      <Trans>Application (client) ID</Trans>
                    ) : zendesk ? (
                      <Trans>Client identifier</Trans>
                    ) : (
                      <Trans>App ID</Trans>
                    )
                  }
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={200}
                  value={clientId}
                  onChange={setClientId}
                />
                <TextField
                  id="migration-client-secret"
                  label={zendesk || microsoft ? <Trans>Client secret</Trans> : <Trans>App Secret</Trans>}
                  hint={<Trans>Stored encrypted and never shown again, not even to you.</Trans>}
                  type="password"
                  autoComplete="new-password"
                  maxLength={500}
                  value={secret}
                  onChange={setSecret}
                />
                {microsoft && (
                  <TextField
                    id="migration-tenant"
                    label={<Trans>Directory (tenant) ID, optional</Trans>}
                    hint={
                      <Trans>
                        Only for an app limited to your organization: its Directory (tenant) ID or a verified domain.
                        Leave it empty otherwise.
                      </Trans>
                    }
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={253}
                    value={tenant}
                    aria-invalid={tenantId !== "" && !TENANT.test(tenantId)}
                    onChange={setTenant}
                  />
                )}
              </>
            )}
          </FieldGroup>
          <ReadsOnly microsoft={microsoft} zendesk={zendesk} provider={provider} scopes={scopes} />
          <ErrorAlert error={signIn.error} />
          <Button type="submit" className="self-start" disabled={!ready || leaving}>
            {leaving && <Spinner data-icon="inline-start" />}
            {microsoft && (reconnecting || failed) ? (
              <Trans>Sign in again</Trans>
            ) : microsoft ? (
              <Trans>Sign in with Microsoft</Trans>
            ) : zendesk ? (
              <Trans>Sign in with Zendesk</Trans>
            ) : (
              <Trans>Sign in with Help Scout</Trans>
            )}
          </Button>
        </form>
      )}
    </Frame>
  )
}
