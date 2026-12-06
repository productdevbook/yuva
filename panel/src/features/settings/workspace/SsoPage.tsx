import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { SettingsPart } from "@/components/SettingsPart"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { PickField, SwitchField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { OidcForm } from "@/features/settings/workspace/OidcForm"
import { SamlForm } from "@/features/settings/workspace/SamlForm"
import { SsoDomains } from "@/features/settings/workspace/SsoDomains"
import { useSso, useSsoMutations } from "@/features/settings/workspace/ssoQueries"
import type { SsoJitRole, SsoProtocol, SsoSettings } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useSession } from "@/lib/session"

function Provider({ sso }: { sso: SsoSettings }) {
  const { t } = useLingui()
  const { removeProvider, removeSaml } = useSsoMutations()
  const [confirm, dialog] = useConfirm()
  const [protocol, setProtocol] = useState<SsoProtocol>(sso.protocol ?? "oidc")
  const remove = sso.protocol === "saml" ? removeSaml : removeProvider
  return (
    <SettingsPart title={<Trans>Provider</Trans>}>
      <Choices<SsoProtocol>
        label={t`Protocol`}
        value={protocol}
        options={[
          ["oidc", t`OpenID Connect`],
          ["saml", t`SAML 2.0`],
        ]}
        onChange={setProtocol}
      />
      {sso.protocol && sso.protocol !== protocol && (
        <Alert>
          <AlertDescription>
            {protocol === "saml" ? (
              <Trans>Saving a SAML provider removes the OpenID Connect provider and its client secret.</Trans>
            ) : (
              <Trans>Saving an OpenID Connect provider removes the SAML provider and its certificates.</Trans>
            )}
          </AlertDescription>
        </Alert>
      )}
      {protocol === "saml" ? <SamlForm sso={sso} /> : <OidcForm key={sso.oidc?.updated_at ?? "new"} sso={sso} />}
      {sso.protocol && (
        <Button
          variant="destructive"
          className="self-start"
          disabled={remove.isPending}
          onClick={() =>
            confirm({
              title: <Trans>Remove the provider?</Trans>,
              description: (
                <Trans>
                  People sign in with a code or a passkey again, and single sign-on stops being required. Your domains
                  stay.
                </Trans>
              ),
              confirm: <Trans>Remove</Trans>,
              run: () => remove.mutate(),
            })
          }
        >
          <Trans>Remove the provider</Trans>
        </Button>
      )}
      <ErrorAlert error={remove.error} />
      {dialog}
    </SettingsPart>
  )
}

function Rules({ sso }: { sso: SsoSettings }) {
  const { t } = useLingui()
  const { rules } = useSsoMutations()
  const ready = !!(sso.oidc || sso.saml) && sso.domains.some((d) => d.state === "verified")
  return (
    <SettingsPart title={<Trans>Sign-in rules</Trans>}>
      <SwitchField
        id="sso-required"
        label={<Trans>Require single sign-on</Trans>}
        hint={
          ready || sso.sso_required ? (
            <Trans>
              People of your verified domains work in this workspace only after signing in through your provider. Owners
              are exempt, so a broken provider never locks you out. Sessions that exist now stop working here, so
              covered members have to sign in again, and their connected apps need approving again.
            </Trans>
          ) : (
            <Trans>Connect a provider and verify a domain first.</Trans>
          )
        }
        checked={sso.sso_required}
        disabled={rules.isPending || (!ready && !sso.sso_required)}
        onChange={(sso_required) => rules.mutate({ sso_required })}
      />
      <SwitchField
        id="sso-jit"
        label={<Trans>Add people on their first sign-in</Trans>}
        hint={
          <Trans>
            Someone of your domains who signs in through the provider and is not a member joins with the role below.
          </Trans>
        }
        checked={sso.jit}
        disabled={rules.isPending}
        onChange={(jit) => rules.mutate({ jit })}
      />
      {sso.jit && (
        <PickField<SsoJitRole>
          id="sso-jit-role"
          label={<Trans>Role for new people</Trans>}
          value={sso.jit_role}
          options={[
            ["agent", t`Agent`],
            ["admin", t`Admin`],
          ]}
          disabled={rules.isPending}
          onChange={(jit_role) => rules.mutate({ jit_role })}
        />
      )}
      <ErrorAlert error={rules.error} />
    </SettingsPart>
  )
}

export function SsoPage() {
  const { isOwner } = useSession()
  const sso = useSso(isOwner)
  return (
    <SettingsPage part="sso">
      <p className="text-sm text-muted-foreground">
        <Trans>
          Let your team sign in through your company's identity provider. Their e-mail address decides which provider
          they use.
        </Trans>
      </p>
      <Loaded query={sso}>
        {(data) => (
          <>
            <Provider sso={data} />
            <SsoDomains sso={data} />
            <Rules sso={data} />
          </>
        )}
      </Loaded>
    </SettingsPage>
  )
}
