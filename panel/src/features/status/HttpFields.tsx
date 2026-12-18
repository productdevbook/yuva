import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon, XIcon } from "lucide-react"

import { IconButton } from "@/components/IconButton"
import { PickSelect } from "@/components/PickSelect"
import { Button } from "@/components/ui/button"
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel, FieldTitle } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { LinkField } from "@/features/linking/LinkForm"
import type { FieldErrors } from "@/features/status/monitorErrors"
import { MonitorField } from "@/features/status/MonitorField"
import { isBodyless, type HeaderRow, type MonitorFields } from "@/features/status/monitorDraft"
import type { StatusMonitorHTTPMethod } from "@/lib/api"

const METHODS: StatusMonitorHTTPMethod[] = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]

type Props = { value: MonitorFields; errors: FieldErrors; onChange: (patch: Partial<MonitorFields>) => void }

function Headers({ value, errors, onChange }: Props) {
  const { t } = useLingui()
  const rows = value.headers
  const set = (key: string, patch: Partial<HeaderRow>) =>
    onChange({ headers: rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) })
  return (
    <Field>
      <FieldTitle>
        <Trans>Headers</Trans>
      </FieldTitle>
      {rows.map((r) => {
        const { key, name, kept } = r
        return (
          <div key={key} className="flex items-center gap-2">
            <Input
              value={name}
              disabled={kept}
              maxLength={100}
              placeholder="Authorization"
              aria-label={t`Header name`}
              onChange={(e) => set(key, { name: e.target.value })}
            />
            {kept ? (
              <Button type="button" variant="outline" onClick={() => set(key, { kept: false })}>
                <Trans>Replace</Trans>
              </Button>
            ) : (
              <Input
                value={r.value}
                maxLength={4096}
                autoComplete="off"
                aria-label={t`Header value`}
                placeholder={t`New value`}
                onChange={(e) => set(key, { value: e.target.value })}
              />
            )}
            <IconButton
              type="button"
              label={t`Remove header ${name}`}
              onClick={() => onChange({ headers: rows.filter((x) => x.key !== key) })}
            >
              <XIcon />
            </IconButton>
          </div>
        )
      })}
      {rows.length < 20 && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-auto! self-start"
          onClick={() =>
            onChange({ headers: [...rows, { key: crypto.randomUUID(), name: "", value: "", kept: false }] })
          }
        >
          <PlusIcon data-icon="inline-start" />
          <Trans>Add header</Trans>
        </Button>
      )}
      {errors.headers ? (
        <FieldError>{errors.headers}</FieldError>
      ) : (
        <FieldDescription>
          <Trans>Values are stored encrypted and never shown again. To change one, replace it.</Trans>
        </FieldDescription>
      )}
    </Field>
  )
}

export function HttpFields(props: Props) {
  const { value, errors, onChange } = props
  return (
    <>
      <LinkField id="monitor-method" label={<Trans>Method</Trans>}>
        <PickSelect
          id="monitor-method"
          value={value.method}
          options={METHODS.map((m) => [m, m])}
          onChange={(m) => onChange({ method: m as StatusMonitorHTTPMethod })}
        />
      </LinkField>
      <Headers {...props} />
      {!isBodyless(value.method) && (
        <LinkField id="monitor-body" label={<Trans>Body</Trans>} hint={errors.body}>
          <Textarea
            id="monitor-body"
            maxLength={16384}
            className="max-h-48 font-mono"
            value={value.body}
            onChange={(e) => onChange({ body: e.target.value })}
          />
        </LinkField>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <MonitorField
          id="monitor-status-min"
          type="number"
          label={<Trans>Expected status from</Trans>}
          value={value.statusMin}
          error={errors.status}
          onChange={(statusMin) => onChange({ statusMin })}
        />
        <MonitorField
          id="monitor-status-max"
          type="number"
          label={<Trans>Expected status to</Trans>}
          value={value.statusMax}
          onChange={(statusMax) => onChange({ statusMax })}
        />
      </div>
      <MonitorField
        id="monitor-keyword"
        maxLength={200}
        label={<Trans>Keyword</Trans>}
        hint={<Trans>Optional. The first 64 KiB of the answer must contain it, upper and lower case matter.</Trans>}
        value={value.keyword}
        error={errors.keyword}
        onChange={(keyword) => onChange({ keyword })}
      />
      <MonitorField
        id="monitor-cert"
        type="number"
        label={<Trans>Warn about the certificate</Trans>}
        hint={<Trans>Days before it expires that the check fails. 0 only checks that it is valid.</Trans>}
        value={value.certWarn}
        error={errors.cert}
        onChange={(certWarn) => onChange({ certWarn })}
      />
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor="monitor-follow">
            <Trans>Follow redirects</Trans>
          </FieldLabel>
          <FieldDescription>
            <Trans>Off, a redirect is judged against the expected status.</Trans>
          </FieldDescription>
        </FieldContent>
        <Switch id="monitor-follow" checked={value.follow} onCheckedChange={(follow) => onChange({ follow })} />
      </Field>
    </>
  )
}
