import { Trans } from "@lingui/react/macro"
import { useState } from "react"

import { CopyText } from "@/components/CopyText"
import { SaveCard } from "@/components/SettingsCard"
import { FieldRow, TextField } from "@/features/settings/inputs"
import { useSsoMutations } from "@/features/settings/workspace/ssoQueries"
import type { SsoSettings } from "@/lib/api"

export const words = (v: string) => v.split(/[\s,]+/).filter(Boolean)

const plain = { autoCapitalize: "off", spellCheck: false, autoComplete: "off" } as const

export function OidcForm({ sso, lead }: { sso: SsoSettings; lead: React.ReactNode }) {
  const { saveProvider } = useSsoMutations()
  const o = sso.oidc
  const [issuer, setIssuer] = useState(o?.issuer ?? "")
  const [clientId, setClientId] = useState(o?.client_id ?? "")
  const [secret, setSecret] = useState("")
  const [scopes, setScopes] = useState(o?.scopes.join(" ") ?? "")
  const [claim, setClaim] = useState(o?.groups_claim ?? "groups")
  const [groups, setGroups] = useState(o?.allowed_groups.join(", ") ?? "")
  const body = {
    issuer: issuer.trim(),
    client_id: clientId.trim(),
    scopes: words(scopes),
    groups_claim: claim.trim() || undefined,
    allowed_groups: words(groups),
  }
  const saved = o && {
    issuer: o.issuer,
    client_id: o.client_id,
    scopes: o.scopes,
    groups_claim: o.groups_claim,
    allowed_groups: o.allowed_groups,
  }
  return (
    <SaveCard
      title={<Trans>Provider</Trans>}
      text={<Trans>Sign-ins in your domains are checked with this identity provider.</Trans>}
      note={<Trans>Yuva reads the provider’s discovery document when you save.</Trans>}
      changed={!!secret.trim() || (saved ? JSON.stringify(body) !== JSON.stringify(saved) : !!issuer.trim())}
      ready={!!body.issuer && !!body.client_id && (!!o || !!secret.trim())}
      saving={saveProvider.isPending}
      error={saveProvider.error}
      onSave={() =>
        saveProvider.mutate(
          { ...body, client_secret: secret.trim() || undefined },
          {
            onSuccess: () => setSecret(""),
          }
        )
      }
    >
      {lead}
      <FieldRow
        id="sso-redirect"
        label={<Trans>Redirect URI</Trans>}
        hint={<Trans>Register this address at your provider as the sign-in redirect.</Trans>}
      >
        <CopyText value={sso.redirect_uri} />
      </FieldRow>
      <TextField
        {...plain}
        id="sso-issuer"
        label={<Trans>Issuer</Trans>}
        hint={<Trans>The provider's address, exactly as its discovery document names it. Yuva reads it on save.</Trans>}
        type="url"
        placeholder="https://accounts.example.com"
        value={issuer}
        onChange={setIssuer}
      />
      <TextField
        {...plain}
        id="sso-client-id"
        label={<Trans>Client ID</Trans>}
        value={clientId}
        onChange={setClientId}
      />
      <TextField
        {...plain}
        id="sso-secret"
        label={<Trans>Client secret</Trans>}
        hint={
          o ? (
            <Trans>A secret is set. Paste a new one to replace it.</Trans>
          ) : (
            <Trans>Stored encrypted and never shown again.</Trans>
          )
        }
        type="password"
        value={secret}
        onChange={setSecret}
      />
      <TextField
        {...plain}
        id="sso-scopes"
        label={<Trans>Extra scopes</Trans>}
        hint={<Trans>Besides openid, email and profile. Okta needs groups for group checks.</Trans>}
        placeholder="groups"
        value={scopes}
        onChange={setScopes}
      />
      <TextField
        {...plain}
        id="sso-groups-claim"
        label={<Trans>Groups claim</Trans>}
        hint={<Trans>The ID token claim that lists a person's groups.</Trans>}
        placeholder="groups"
        value={claim}
        onChange={setClaim}
      />
      <TextField
        {...plain}
        id="sso-groups"
        label={<Trans>Allowed groups</Trans>}
        hint={<Trans>Separate with commas. Leave empty to let everyone in your domains sign in.</Trans>}
        value={groups}
        onChange={setGroups}
      />
    </SaveCard>
  )
}
