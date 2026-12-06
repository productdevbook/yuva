import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { PickSelect } from "@/components/PickSelect"
import { SaveForm } from "@/components/SaveForm"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { hostOnly, splitLines } from "@/features/analytics/domains"
import { useUpdateProperty } from "@/features/analytics/queries"
import { useAnalyticsText } from "@/features/analytics/text"
import type { AnalyticsPlatform, AnalyticsProperty, AnalyticsPropertyUpdate } from "@/lib/api"
import { timeZones } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

const PLATFORMS: AnalyticsPlatform[] = ["web", "ios", "android"]
const NONE = "none"

export function General({ p }: { p: AnalyticsProperty }) {
  const { t } = useLingui()
  const text = useAnalyticsText()
  const inboxes = useInboxes().data ?? []
  const zones = timeZones()
  const update = useUpdateProperty(p.id)
  const [name, setName] = useState(p.name)
  const [domains, setDomains] = useState(p.domains.join("\n"))
  const [zone, setZone] = useState(p.timezone)
  const [currency, setCurrency] = useState(p.currency)
  const [inbox, setInbox] = useState(p.inbox_id ?? NONE)
  const [audience, setAudience] = useState(p.audience)
  const [collection, setCollection] = useState(p.collection)
  const [platforms, setPlatforms] = useState(p.platforms)
  const hosts = splitLines(domains).map(hostOnly).filter(Boolean)
  const next = {
    name: name.trim(),
    domains: hosts,
    timezone: zone,
    currency,
    inbox_id: inbox === NONE ? null : inbox,
    audience,
    collection,
    platforms: PLATFORMS.filter((x) => platforms.includes(x)),
  } satisfies AnalyticsPropertyUpdate
  const now: typeof next = {
    name: p.name,
    domains: p.domains,
    timezone: p.timezone,
    currency: p.currency,
    inbox_id: p.inbox_id ?? null,
    audience: p.audience,
    collection: p.collection,
    platforms: PLATFORMS.filter((x) => p.platforms.includes(x)),
  }
  return (
    <SaveForm
      changed={JSON.stringify(next) !== JSON.stringify(now)}
      ready={
        !!next.name && hosts.length > 0 && platforms.length > 0 && zones.includes(zone) && /^[A-Z]{3}$/.test(currency)
      }
      saving={update.isPending}
      error={update.error}
      onSave={() =>
        update.mutate({ ...next, ...(audience === "children" ? { consent_features: [], tracked_props: [] } : {}) })
      }
    >
      <Field>
        <FieldLabel htmlFor="ap-name">
          <Trans>Name</Trans>
        </FieldLabel>
        <Input id="ap-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field>
        <FieldLabel htmlFor="ap-domains">
          <Trans>Domains</Trans>
        </FieldLabel>
        <Textarea id="ap-domains" dir="ltr" rows={3} value={domains} onChange={(e) => setDomains(e.target.value)} />
        <FieldDescription>
          <Trans>One per line. *.example.com covers every subdomain, but not example.com itself.</Trans>
        </FieldDescription>
      </Field>
      <FieldSet>
        <FieldLegend variant="label">
          <Trans>Platforms</Trans>
        </FieldLegend>
        <div className="flex flex-wrap gap-5">
          {PLATFORMS.map((x) => (
            <Field key={x} orientation="horizontal" className="w-auto">
              <Checkbox
                id={`ap-${x}`}
                checked={platforms.includes(x)}
                onCheckedChange={(on) => setPlatforms(on ? [...platforms, x] : platforms.filter((y) => y !== x))}
              />
              <FieldLabel htmlFor={`ap-${x}`}>{text.platform[x]}</FieldLabel>
            </Field>
          ))}
        </div>
        {platforms.length === 0 ? (
          <FieldError>
            <Trans>Pick at least one platform.</Trans>
          </FieldError>
        ) : (
          <FieldDescription>
            <Trans>
              Apps send without a domain, so only the platforms turned on here are counted. Events from your backend
              need no platform.
            </Trans>
          </FieldDescription>
        )}
      </FieldSet>
      <Field>
        <FieldLabel htmlFor="ap-zone">
          <Trans>Time zone</Trans>
        </FieldLabel>
        <Input id="ap-zone" list="ap-zones" value={zone} onChange={(e) => setZone(e.target.value)} />
        <datalist id="ap-zones">
          {zones.map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
        <FieldDescription>
          <Trans>A change applies to new events. Days already counted keep their zone.</Trans>
        </FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="ap-currency">
          <Trans>Currency</Trans>
        </FieldLabel>
        <Input
          id="ap-currency"
          dir="ltr"
          maxLength={3}
          value={currency}
          onChange={(e) => setCurrency(e.target.value.toUpperCase())}
        />
        <FieldDescription>
          <Trans>For revenue, an ISO code like EUR.</Trans>
        </FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="ap-inbox">
          <Trans>Inbox</Trans>
        </FieldLabel>
        <PickSelect
          id="ap-inbox"
          value={inbox}
          onChange={setInbox}
          options={[[NONE, t`None, owners and admins only`], ...inboxes.map((i): [string, string] => [i.id, i.name])]}
        />
        <FieldDescription>
          <Trans>Agents of this inbox can see the numbers.</Trans>
        </FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="ap-audience">
          <Trans>Audience</Trans>
        </FieldLabel>
        <PickSelect
          id="ap-audience"
          value={audience}
          onChange={(v) => setAudience(v as typeof audience)}
          options={[
            ["general", t`General`],
            ["children", t`Children`],
          ]}
        />
        <FieldDescription>
          {audience === "children" ? (
            <Trans>Only the country is kept, never the region or city.</Trans>
          ) : (
            <Trans>Choose children for a site made for children.</Trans>
          )}
        </FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="ap-collection">
          <Trans>Collection</Trans>
        </FieldLabel>
        <PickSelect
          id="ap-collection"
          value={collection}
          onChange={(v) => setCollection(v as typeof collection)}
          options={[
            ["anonymous", t`Without cookies, for everyone`],
            ["consent", t`Only with consent`],
          ]}
        />
        <FieldDescription>
          {collection === "consent" ? (
            <Trans>
              Events count only after the page calls yuva.consent with analytics set to true. Install the script with
              data-consent="required".
            </Trans>
          ) : (
            <Trans>
              Counts every visitor without asking: nothing is stored on the device and no IP address is kept.
            </Trans>
          )}
        </FieldDescription>
      </Field>
    </SaveForm>
  )
}
