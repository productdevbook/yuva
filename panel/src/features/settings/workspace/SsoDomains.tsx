import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { SelectList } from "@/components/SelectList"
import { SettingsPart } from "@/components/SettingsPart"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useSsoMutations } from "@/features/settings/workspace/ssoQueries"
import type { SsoDomain, SsoSettings } from "@/lib/api"

function Waiting({ d }: { d: SsoDomain }) {
  const { verifyDomain } = useSsoMutations()
  const name = d.domain
  return (
    <section className="flex flex-col gap-3 text-sm">
      <h3 className="font-medium">{name}</h3>
      <p className="text-muted-foreground">
        <Trans>Create this TXT record at your DNS provider, then press Verify. It can take a while to appear.</Trans>
      </p>
      <CopyText value={d.txt_name} />
      <CopyText value={d.txt_value} />
      <ErrorAlert error={d.problem ?? verifyDomain.error} />
      <Button className="self-start" disabled={verifyDomain.isPending} onClick={() => verifyDomain.mutate(d)}>
        <Trans>Verify</Trans>
      </Button>
    </section>
  )
}

export function SsoDomains({ sso }: { sso: SsoSettings }) {
  const { t } = useLingui()
  const { addDomain, removeDomain } = useSsoMutations()
  const [domain, setDomain] = useState("")
  const name = domain.trim().toLowerCase()
  return (
    <SettingsPart
      title={<Trans>E-mail domains</Trans>}
      text={
        <Trans>
          Only the exact domain is claimed, not its subdomains. Add eu.example.com on its own if people use such
          addresses.
        </Trans>
      }
    >
      {sso.domains.length > 0 && (
        <SelectList
          label={t`E-mail domains`}
          rows={sso.domains.map((d) => ({
            id: d.id,
            name: d.domain,
            end: (
              <Badge variant="outline">
                {d.state === "verified" ? <Trans>Verified</Trans> : <Trans>Waiting for the record</Trans>}
              </Badge>
            ),
          }))}
          remove={{
            description: (
              <Trans>
                People with this domain stop signing in through your provider. Removing the last verified domain turns
                off required single sign-on.
              </Trans>
            ),
            run: (id) => removeDomain.mutateAsync(sso.domains.find((d) => d.id === id)!),
          }}
        />
      )}
      {sso.domains
        .filter((d) => d.state !== "verified")
        .map((d) => (
          <Waiting key={d.id} d={d} />
        ))}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          addDomain.mutate(name, { onSuccess: () => setDomain("") })
        }}
      >
        <Input
          aria-label={t`Add a domain`}
          placeholder="example.com"
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
        />
        <Button type="submit" variant="outline" disabled={!name || addDomain.isPending}>
          <Trans>Add a domain</Trans>
        </Button>
      </form>
      <ErrorAlert error={addDomain.error} />
    </SettingsPart>
  )
}
