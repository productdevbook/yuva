import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { SettingsPart } from "@/components/SettingsPart"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { DomainState } from "@/features/public/DomainState"
import { ApiError, type StatusCustomDomain } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatRelative } from "@/lib/format"

const HOST = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

const hostOf = (v: string) =>
  v
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\.$/, "")

type Save = {
  mutate: (body: { custom_domain: string | null }) => void
  isPending: boolean
  error: unknown
}

function Added({ d, save }: { d: StatusCustomDomain; save: Save }) {
  const { t, i18n } = useLingui()
  const [confirm, dialog] = useConfirm()
  const ended = d.state === "off" || (d.state === "failed" && (d.problem === "taken" || d.problem === "expired"))
  const cf = d.cloudflare
  const last = d.checked_at && formatRelative(d.checked_at, i18n.locale)
  const next = !ended && d.next_check_at && formatRelative(d.next_check_at, i18n.locale)
  const states: Record<string, string> = {
    active: t`Active`,
    pending: t`Pending`,
    blocked: t`Blocked`,
    initializing: t`Waiting for validation`,
    pending_validation: t`Waiting for validation`,
  }
  const word = (v?: string) => (v ? (states[v] ?? v) : t`Pending`)
  const names = {
    pending: t`Waiting for DNS`,
    verified: t`Verified`,
    failed: t`Needs attention`,
    off: t`Turned off`,
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium wrap-anywhere" dir="ltr">
          {d.domain}
        </span>
        <Badge variant="outline">{names[d.state]}</Badge>
      </div>
      <DomainState d={d} />
      {d.state === "verified" && d.certificates === "cloudflare" && (
        <>
          <Facts
            rows={[
              [t`Hostname`, word(cf?.status)],
              [t`Certificate`, word(cf?.ssl_status)],
            ]}
          />
          {cf?.errors?.map((e) => (
            <ErrorAlert key={e} error={e} />
          ))}
        </>
      )}
      {d.state !== "off" && !(d.state === "failed" && d.problem === "taken") && (
        <div className="flex flex-col gap-2 text-sm">
          <h3 className="font-medium">
            <Trans>CNAME record</Trans>
          </h3>
          <CopyText value={d.domain} />
          <CopyText value={d.cname_target} />
          <h3 className="mt-2 font-medium">
            <Trans>TXT record</Trans>
          </h3>
          <CopyText value={d.txt_name} />
          <CopyText value={d.txt_value} />
        </div>
      )}
      {(last || next) && (
        <p className="text-sm text-muted-foreground">
          {last && <Trans>Last checked {last}.</Trans>} {next && <Trans>Next check {next}.</Trans>}
        </p>
      )}
      <ErrorAlert error={save.error} />
      <div className="flex gap-2">
        <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate({ custom_domain: d.domain })}>
          {ended ? <Trans>Start over</Trans> : <Trans>Check now</Trans>}
        </Button>
        <Button
          variant="ghost"
          disabled={save.isPending}
          onClick={() =>
            confirm({
              title: <Trans>Remove {d.domain}?</Trans>,
              description: (
                <Trans>The page stops answering on this domain. Its address on this server keeps working.</Trans>
              ),
              confirm: <Trans>Remove domain</Trans>,
              run: () => save.mutate({ custom_domain: null }),
            })
          }
        >
          <Trans>Remove</Trans>
        </Button>
      </div>
      {dialog}
    </div>
  )
}

function Add({ example, save }: { example: string; save: Save }) {
  const { t } = useLingui()
  const [value, setValue] = useState("")
  const host = hostOf(value)
  const refused = save.error instanceof ApiError && save.error.status === 400
  const off = refused && !!(save.error as ApiError).detail?.includes("YUVA_STATUS_DOMAINS")
  const problem = off
    ? t`This server does not offer own domains. Ask its operator to turn them on.`
    : refused
      ? t`This is not a domain this page can use. Use a name like ${example} that is not one of this server’s own addresses.`
      : undefined
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (HOST.test(host)) save.mutate({ custom_domain: host })
      }}
    >
      <FieldGroup>
        <Field data-invalid={!!problem || undefined}>
          <FieldLabel htmlFor="own-domain">
            <Trans>Domain</Trans>
          </FieldLabel>
          <Input
            id="own-domain"
            dir="ltr"
            value={value}
            placeholder={example}
            spellCheck={false}
            autoCapitalize="none"
            disabled={off}
            aria-invalid={!!problem || undefined}
            onChange={(e) => setValue(e.target.value)}
          />
          {problem ? (
            <FieldError>{problem}</FieldError>
          ) : (
            <FieldDescription>
              <Trans>Yuva then shows two DNS records to add, and the page answers once it has seen them.</Trans>
            </FieldDescription>
          )}
        </Field>
        {!problem && <ErrorAlert error={save.error} />}
        {value && (
          <Button type="submit" className="self-start" disabled={!HOST.test(host) || save.isPending || off}>
            <Trans>Add domain</Trans>
          </Button>
        )}
      </FieldGroup>
    </form>
  )
}

export function OwnDomain({
  page,
  example,
  save,
}: {
  page: { custom_domain?: StatusCustomDomain; own_domains?: unknown }
  example: string
  save: Save
}) {
  if (!page.own_domains) return null
  return (
    <SettingsPart
      title={<Trans>Own domain</Trans>}
      text={<Trans>Show this page on your own address instead of this server’s.</Trans>}
    >
      {page.custom_domain ? <Added d={page.custom_domain} save={save} /> : <Add example={example} save={save} />}
    </SettingsPart>
  )
}
