import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { Button } from "@/components/ui/button"
import { DangerCard, SaveCard } from "@/components/SettingsCard"
import { CheckLine, Segments } from "@/components/SettingsBlocks"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { OidcForm } from "@/features/settings/workspace/OidcForm"
import { SamlForm } from "@/features/settings/workspace/SamlForm"
import { JoinRoleCard, SsoDomains, WaitingDomain } from "@/features/settings/workspace/SsoDomains"
import { useSso, useSsoMutations } from "@/features/settings/workspace/ssoQueries"
import type { SsoJitRole, SsoProtocol, SsoSettings } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useSession } from "@/lib/session"

function Provider({ sso }: { sso: SsoSettings }) {
  const { t } = useLingui()
  const [protocol, setProtocol] = useState<SsoProtocol>(sso.protocol ?? "oidc")
  const lead = (
    <div className="flex flex-col gap-1">
      <span className="text-[13px] font-medium">
        <Trans>Protocol</Trans>
      </span>
      <Segments<SsoProtocol>
        label={t`Protocol`}
        value={protocol}
        options={[
          ["oidc", t`OpenID Connect`],
          ["saml", t`SAML 2.0`],
        ]}
        onChange={setProtocol}
      />
      <p className="text-xs text-muted-foreground">
        {sso.protocol && sso.protocol !== protocol ? (
          protocol === "saml" ? (
            <Trans>Saving a SAML provider removes the OpenID Connect provider and its client secret.</Trans>
          ) : (
            <Trans>Saving an OpenID Connect provider removes the SAML provider and its certificates.</Trans>
          )
        ) : (
          <Trans>Saving the other protocol removes this provider and its secrets.</Trans>
        )}
      </p>
    </div>
  )
  return protocol === "saml" ? (
    <SamlForm sso={sso} lead={lead} />
  ) : (
    <OidcForm key={sso.oidc?.updated_at ?? "new"} sso={sso} lead={lead} />
  )
}

function RemoveProvider({ sso }: { sso: SsoSettings }) {
  const { removeProvider, removeSaml } = useSsoMutations()
  const [confirm, dialog] = useConfirm()
  const remove = sso.protocol === "saml" ? removeSaml : removeProvider
  return (
    <>
      <DangerCard
        title={<Trans>Remove the provider</Trans>}
        text={
          <Trans>
            People sign in with a code or a passkey again, and single sign-on stops being required. Your domains stay.
          </Trans>
        }
        note={<Trans>Its secrets are deleted; you enter them again to set it up.</Trans>}
        action={
          <Button
            variant="destructive"
            size="sm"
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
            <Trans>Remove the provider…</Trans>
          </Button>
        }
      />
      <ErrorAlert error={remove.error} />
      {dialog}
    </>
  )
}

function Rules({ sso }: { sso: SsoSettings }) {
  const { t } = useLingui()
  const { rules } = useSsoMutations()
  const [required, setRequired] = useState(sso.sso_required)
  const [jit, setJit] = useState(sso.jit)
  const [role, setRole] = useState<SsoJitRole>(sso.jit_role)
  const ready = !!(sso.oidc || sso.saml) && sso.domains.some((d) => d.state === "verified")
  return (
    <SaveCard
      title={<Trans>Sign-in rules</Trans>}
      text={<Trans>How people of your verified domains sign in here.</Trans>}
      note={
        <Trans>When it becomes required, covered members sign in again and approve their connected apps again.</Trans>
      }
      changed={required !== sso.sso_required || jit !== sso.jit || role !== sso.jit_role}
      saving={rules.isPending}
      error={rules.error}
      onSave={() =>
        rules.mutate({
          ...(required !== sso.sso_required ? { sso_required: required } : {}),
          ...(jit !== sso.jit ? { jit } : {}),
          ...(role !== sso.jit_role ? { jit_role: role } : {}),
        })
      }
    >
      <CheckLine
        id="sso-required"
        title={<Trans>Require single sign-on</Trans>}
        hint={
          ready || sso.sso_required ? (
            <Trans>
              They work here only after signing in through your provider. Owners are exempt, so a broken provider never
              locks you out.
            </Trans>
          ) : (
            <Trans>Connect a provider and verify a domain first.</Trans>
          )
        }
        checked={required}
        disabled={!ready && !sso.sso_required}
        onChange={setRequired}
      />
      <CheckLine
        id="sso-jit"
        title={<Trans>Add people on their first sign-in</Trans>}
        hint={<Trans>Someone who signs in through the provider and is not a member joins with the role below.</Trans>}
        checked={jit}
        onChange={setJit}
      />
      {jit && (
        <div className="flex max-w-60 flex-col gap-1 ps-6">
          <label htmlFor="sso-jit-role" className="text-[13px] font-medium">
            <Trans>Role for new people</Trans>
          </label>
          <PickSelect
            id="sso-jit-role"
            value={role}
            options={[
              ["agent", t`Agent`],
              ["admin", t`Admin`],
            ]}
            onChange={(v) => setRole(v as SsoJitRole)}
          />
        </div>
      )}
    </SaveCard>
  )
}

export function SsoPage() {
  const { isOwner } = useSession()
  const sso = useSso(isOwner)
  return (
    <SettingsPage
      part="sso"
      intro={<Trans>Your team signs in to Yuva through your company’s identity provider.</Trans>}
    >
      <Loaded query={sso}>
        {(data) => (
          <>
            {data.domains
              .filter((d) => d.state !== "verified")
              .map((d) => (
                <WaitingDomain key={d.id} d={d} />
              ))}
            <SsoDomains sso={data} />
            <JoinRoleCard sso={data} />
            <Provider sso={data} />
            <Rules key={`${data.sso_required}|${data.jit}|${data.jit_role}`} sso={data} />
            {data.protocol && <RemoveProvider sso={data} />}
          </>
        )}
      </Loaded>
    </SettingsPage>
  )
}
