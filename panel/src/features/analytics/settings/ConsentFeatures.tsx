import { Trans } from "@lingui/react/macro"
import { useState } from "react"

import { SaveForm } from "@/components/SaveForm"
import { SettingsPart } from "@/components/SettingsPart"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field"
import { useUpdateProperty } from "@/features/analytics/queries"
import type { AnalyticsConsentFeature, AnalyticsProperty } from "@/lib/api"
import { useSession } from "@/lib/session"

function Form({ p }: { p: AnalyticsProperty }) {
  const update = useUpdateProperty(p.id)
  const [persistent, setPersistent] = useState(p.consent_features.includes("persistent"))
  const [identify, setIdentify] = useState(p.consent_features.includes("identify"))
  const linkable = persistent && !!p.inbox_id
  const next: AnalyticsConsentFeature[] = [
    ...(persistent ? (["persistent"] as const) : []),
    ...(linkable && identify ? (["identify"] as const) : []),
  ]
  return (
    <SaveForm
      changed={next.toSorted().join() !== p.consent_features.toSorted().join()}
      saving={update.isPending}
      error={update.error}
      onSave={() => update.mutate({ consent_features: next })}
    >
      <Field orientation="horizontal">
        <Checkbox
          id="ap-persistent"
          checked={persistent}
          onCheckedChange={(on) => {
            setPersistent(on)
            if (!on) setIdentify(false)
          }}
        />
        <FieldContent>
          <FieldLabel htmlFor="ap-persistent">
            <Trans>Persistent id</Trans>
          </FieldLabel>
          <FieldDescription>
            <Trans>
              With yuva.consent and persistent set to true, the device keeps a random id for 13 months. The visitor
              counts once over several days, is told apart as new or returning, fills retention and is followed across
              days in funnels. Never under Do Not Track or Global Privacy Control.
            </Trans>
          </FieldDescription>
        </FieldContent>
      </Field>
      <Field orientation="horizontal" data-disabled={!linkable || undefined}>
        <Checkbox
          id="ap-identify"
          checked={linkable && identify}
          disabled={!linkable}
          onCheckedChange={(on) => setIdentify(on)}
        />
        <FieldContent>
          <FieldLabel htmlFor="ap-identify">
            <Trans>Link signed-in users to their contact</Trans>
          </FieldLabel>
          <FieldDescription>
            {!persistent ? (
              <Trans>Needs the persistent id: a visitor is linked through it.</Trans>
            ) : !p.inbox_id ? (
              <Trans>Needs a linked inbox under General: its identity secret signs the tokens.</Trans>
            ) : (
              <Trans>
                yuva.identify with a token from your backend, signed like a chat session, links the visitor’s visits to
                their contact. They show on the contact’s page under Recent visits. Forged or reused tokens are ignored.
              </Trans>
            )}
          </FieldDescription>
        </FieldContent>
      </Field>
    </SaveForm>
  )
}

export function ConsentFeatures({ p }: { p: AnalyticsProperty }) {
  const { canManage } = useSession()
  const children = p.audience === "children"
  return (
    <SettingsPart
      title={<Trans>Consent features</Trans>}
      text={
        children ? (
          <Trans>Properties for children never keep an id on the device or link visits to a contact.</Trans>
        ) : (
          <Trans>
            Offered only to visitors who agree in your consent tool. Everyone else is counted exactly as before, one day
            at a time and without anything stored on the device.
          </Trans>
        )
      }
    >
      {children ? null : canManage ? (
        <Form p={p} />
      ) : (
        <p className="text-sm">
          {p.consent_features.includes("identify") ? (
            <Trans>Consented visitors keep a persistent id, and signed-in users are linked to their contact.</Trans>
          ) : p.consent_features.includes("persistent") ? (
            <Trans>Consented visitors keep a persistent id.</Trans>
          ) : (
            <Trans>No consent features are offered.</Trans>
          )}
        </p>
      )}
    </SettingsPart>
  )
}
