import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon, XIcon } from "lucide-react"
import { useState } from "react"

import { IconButton } from "@/components/IconButton"
import { SaveForm } from "@/components/SaveForm"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useUpdateProperty } from "@/features/analytics/queries"
import { ConsentFeatures } from "@/features/analytics/settings/ConsentFeatures"
import type { AnalyticsPathRule, AnalyticsProperty } from "@/lib/api"
import { useSession } from "@/lib/session"

function lines(s: string) {
  return s
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean)
}

function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b)
}

function Rules({ rules, onChange }: { rules: AnalyticsPathRule[]; onChange: (r: AnalyticsPathRule[]) => void }) {
  const { t } = useLingui()
  return (
    <>
      {rules.map((r, i) => (
        <div key={i} className="flex items-center gap-2" dir="ltr">
          <Input
            value={r.pattern}
            placeholder="/orders/*"
            aria-label={t`Pattern`}
            onChange={(e) => onChange(rules.with(i, { ...r, pattern: e.target.value }))}
          />
          <span aria-hidden className="text-muted-foreground">
            →
          </span>
          <Input
            value={r.replacement}
            placeholder="/orders/:id"
            aria-label={t`Counted as`}
            onChange={(e) => onChange(rules.with(i, { ...r, replacement: e.target.value }))}
          />
          <IconButton type="button" label={t`Remove rule`} onClick={() => onChange(rules.toSpliced(i, 1))}>
            <XIcon />
          </IconButton>
        </div>
      ))}
      {rules.length < 50 && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => onChange([...rules, { pattern: "", replacement: "" }])}
        >
          <PlusIcon data-icon="inline-start" />
          <Trans>Add a rule</Trans>
        </Button>
      )}
    </>
  )
}

function Excluded({ p }: { p: AnalyticsProperty }) {
  const update = useUpdateProperty(p.id)
  const [paths, setPaths] = useState(p.excluded_paths.join("\n"))
  const [ips, setIps] = useState(p.excluded_ips.join("\n"))
  const [rules, setRules] = useState(p.path_rules)
  const next = {
    excluded_paths: lines(paths),
    excluded_ips: lines(ips),
    path_rules: rules
      .map((r) => ({ pattern: r.pattern.trim(), replacement: r.replacement.trim() }))
      .filter((r) => r.pattern && r.replacement),
  }
  const now = {
    excluded_paths: p.excluded_paths,
    excluded_ips: p.excluded_ips,
    path_rules: p.path_rules.map(({ pattern, replacement }) => ({ pattern, replacement })),
  }
  return (
    <SaveForm
      changed={!same(next, now)}
      saving={update.isPending}
      error={update.error}
      onSave={() => update.mutate(next)}
    >
      <Field>
        <FieldLabel htmlFor="ap-paths">
          <Trans>Pages not counted</Trans>
        </FieldLabel>
        <Textarea
          id="ap-paths"
          dir="ltr"
          rows={3}
          value={paths}
          placeholder={"/admin/**\n/preview/*"}
          onChange={(e) => setPaths(e.target.value)}
        />
        <FieldDescription>
          <Trans>One path per line, up to 50. * stands for one part of the path, ** for any number of them.</Trans>
        </FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="ap-ips">
          <Trans>Addresses not counted</Trans>
        </FieldLabel>
        <Textarea
          id="ap-ips"
          dir="ltr"
          rows={3}
          value={ips}
          placeholder={"203.0.113.7\n198.51.100.0/24"}
          onChange={(e) => setIps(e.target.value)}
        />
        <FieldDescription>
          <Trans>One IP address or range per line, up to 50, such as your office or a monitoring service.</Trans>
        </FieldDescription>
      </Field>
      <FieldSet>
        <FieldLegend variant="label">
          <Trans>Path rules</Trans>
        </FieldLegend>
        <FieldDescription>
          <Trans>
            Pages that match a pattern are counted under one path, so every order page adds up as one. Addresses in a
            path are always replaced.
          </Trans>
        </FieldDescription>
        <Rules rules={rules} onChange={setRules} />
      </FieldSet>
    </SaveForm>
  )
}

function TrackedProps({ p }: { p: AnalyticsProperty }) {
  const { canManage } = useSession()
  const update = useUpdateProperty(p.id)
  const [value, setValue] = useState(p.tracked_props.join("\n"))
  const props = [...new Set(lines(value))]
  const bad = props.some((k) => k.length > 300 || k.startsWith("$") || k.startsWith("yuva_"))
  const many = props.length > 10
  return (
    <SettingsPart
      title={<Trans>Tracked props</Trans>}
      text={
        p.audience === "children" ? (
          <Trans>Properties for children keep no props, so none can be tracked.</Trans>
        ) : (
          <Trans>
            A tracked prop is also kept in the daily totals, so its breakdown lasts after the detailed records are gone.
          </Trans>
        )
      }
    >
      {p.audience === "children" ? null : canManage ? (
        <SaveForm
          changed={!same(props, p.tracked_props)}
          ready={!bad && !many}
          saving={update.isPending}
          error={update.error}
          onSave={() => update.mutate({ tracked_props: props })}
        >
          <Field data-invalid={bad || many || undefined}>
            <FieldLabel htmlFor="ap-props">
              <Trans>Props</Trans>
            </FieldLabel>
            <Textarea
              id="ap-props"
              dir="ltr"
              rows={3}
              value={value}
              aria-invalid={bad || many || undefined}
              placeholder={"plan\nseats"}
              onChange={(e) => setValue(e.target.value)}
            />
            {many ? (
              <FieldError>
                <Trans>At most 10 props can be tracked.</Trans>
              </FieldError>
            ) : bad ? (
              <FieldError>
                <Trans>A prop name has at most 300 characters and does not start with $ or yuva_.</Trans>
              </FieldError>
            ) : (
              <FieldDescription>
                <Trans>One prop name per line, up to 10, such as plan.</Trans>
              </FieldDescription>
            )}
          </Field>
        </SaveForm>
      ) : (
        <p className="text-sm" dir="auto">
          {p.tracked_props.join(", ") || <Trans>No props are tracked.</Trans>}
        </p>
      )}
    </SettingsPart>
  )
}

export function Tracking({ p }: { p: AnalyticsProperty }) {
  const { canManage } = useSession()
  return (
    <>
      {canManage && (
        <SettingsPart title={<Trans>What is counted</Trans>}>
          <Excluded p={p} />
        </SettingsPart>
      )}
      <TrackedProps p={p} />
      <ConsentFeatures p={p} />
    </>
  )
}
