import { Trans, useLingui } from "@lingui/react/macro"
import { TriangleAlertIcon } from "lucide-react"
import { useState } from "react"

import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardRow } from "@/components/SettingsCard"
import { Dot, KeyValues } from "@/components/SettingsBlocks"
import { useSsoMutations } from "@/features/settings/workspace/ssoQueries"
import type { SsoDomain, SsoSettings } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDate, formatDateTime } from "@/lib/format"

export function WaitingDomain({ d }: { d: SsoDomain }) {
  const { t, i18n } = useLingui()
  const { verifyDomain } = useSsoMutations()
  const name = d.domain
  const checked = d.checked_at && formatDateTime(d.checked_at, i18n.locale)
  return (
    <Card
      tone="warn"
      icon={<TriangleAlertIcon />}
      title={<Trans>{name} is not verified</Trans>}
      text={
        <Trans>
          People with addresses at this domain cannot sign in through your provider yet. Add this TXT record at your DNS
          provider, then press Verify.
        </Trans>
      }
      foot={
        <>
          <p>
            {checked ? (
              <Trans>Last checked {checked}; a new record can take a while to appear.</Trans>
            ) : (
              <Trans>A new record can take a while to appear.</Trans>
            )}
          </p>
          <Button size="sm" variant="outline" disabled={verifyDomain.isPending} onClick={() => verifyDomain.mutate(d)}>
            <Trans>Verify</Trans>
          </Button>
        </>
      }
    >
      <KeyValues
        rows={[
          [t`Name`, <CopyText key="n" value={d.txt_name} />],
          [t`Value`, <CopyText key="v" value={d.txt_value} />],
        ]}
      />
      <ErrorAlert error={d.problem ?? verifyDomain.error} />
    </Card>
  )
}

export function SsoDomains({ sso }: { sso: SsoSettings }) {
  const { t, i18n } = useLingui()
  const { addDomain, removeDomain } = useSsoMutations()
  const [confirm, dialog] = useConfirm()
  const [domain, setDomain] = useState("")
  const name = domain.trim().toLowerCase()
  return (
    <Card
      title={<Trans>E-mail domains</Trans>}
      text={<Trans>Addresses at these domains sign in through your provider; subdomains are added on their own.</Trans>}
      rows={
        <div className="border-t">
          <div role="list" aria-label={t`E-mail domains`}>
            {sso.domains.map((d) => {
              const dn = d.domain
              const when = formatDate(d.verified_at ?? d.created_at, i18n.locale)
              return (
                <CardRow
                  key={d.id}
                  title={dn}
                  text={d.state === "verified" ? <Trans>verified {when}</Trans> : <Trans>added {when}</Trans>}
                  end={
                    <>
                      {d.state === "verified" ? (
                        <Dot tone="good">
                          <Trans>Verified</Trans>
                        </Dot>
                      ) : (
                        <Dot tone="warn">
                          <Trans>Waiting for the record</Trans>
                        </Dot>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t`Remove ${dn}`}
                        onClick={() =>
                          confirm({
                            title: <Trans>Remove {dn}?</Trans>,
                            description: (
                              <Trans>
                                People with this domain stop signing in through your provider. Removing the last
                                verified domain turns off required single sign-on.
                              </Trans>
                            ),
                            confirm: <Trans>Remove</Trans>,
                            run: () => removeDomain.mutate(d),
                          })
                        }
                      >
                        <Trans>Remove…</Trans>
                      </Button>
                    </>
                  }
                />
              )
            })}
          </div>
          <form
            className="flex flex-wrap gap-2 border-t px-4 py-2.5 sm:px-[18px]"
            onSubmit={(e) => {
              e.preventDefault()
              if (name) addDomain.mutate(name, { onSuccess: () => setDomain("") })
            }}
          >
            <Input
              aria-label={t`Add a domain`}
              placeholder="example.com"
              autoCapitalize="off"
              autoComplete="off"
              spellCheck={false}
              className="max-w-[400px] min-w-0 flex-1"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
            />
            <Button type="submit" variant="outline" disabled={!name || addDomain.isPending}>
              <Trans>Add domain</Trans>
            </Button>
          </form>
          {(addDomain.error || removeDomain.error) && (
            <div className="border-t px-4 py-3">
              <ErrorAlert error={addDomain.error ?? removeDomain.error} />
            </div>
          )}
          {dialog}
        </div>
      }
      foot={
        <p>
          <Trans>Up to 50 domains. Removing the last verified domain turns off required single sign-on.</Trans>
        </p>
      }
    />
  )
}
