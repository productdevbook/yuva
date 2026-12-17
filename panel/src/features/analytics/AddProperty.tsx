import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { PickSelect } from "@/components/PickSelect"
import { SubmitRow } from "@/components/SubmitRow"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { hostOnly, splitLines } from "@/features/analytics/domains"
import { useCreateProperty } from "@/features/analytics/queries"
import { useProductInbox } from "@/lib/products"
import { timeZones } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

const NO_INBOX = "none"
const SNIPPET = { web: "html", ios: "swift", android: "kotlin" }

export function AddProperty({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const inboxes = useInboxes().data ?? []
  const create = useCreateProperty()
  const [kind, setKind] = useState<keyof typeof SNIPPET>("web")
  const [name, setName] = useState("")
  const [domains, setDomains] = useState("")
  const [inbox, setInbox] = useState(useProductInbox() || NO_INBOX)
  const hosts = splitLines(domains).map(hostOnly).filter(Boolean)
  const submit = () => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    create.mutate(
      {
        name: name.trim(),
        domains: hosts,
        platforms: [kind],
        inbox_id: inbox === NO_INBOX ? undefined : inbox,
        timezone: timeZones().includes(zone) ? zone : "UTC",
      },
      { onSuccess: (p) => navigate(`/analytics/${p.id}/settings?tab=install&snippet=${SNIPPET[kind]}`) }
    )
  }
  return (
    <PanelDialog
      title={<Trans>Add a website or app</Trans>}
      description={
        <Trans>
          Count visitors, pages, sources, places and devices without cookies and without storing IP addresses.
        </Trans>
      }
      onClose={onClose}
    >
      <form
        className="flex min-w-0 flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <FieldGroup>
          <Choices
            label={t`Platform`}
            value={kind}
            onChange={setKind}
            options={[
              ["web", t`Website`],
              ["ios", t`iOS app`],
              ["android", t`Android app`],
            ]}
          />
          <Field>
            <FieldLabel htmlFor="property-name">
              <Trans>Name</Trans>
            </FieldLabel>
            <Input
              id="property-name"
              autoFocus
              maxLength={100}
              value={name}
              placeholder={kind === "web" ? t`For example Fieldnote website` : t`For example Fieldnote for iPhone`}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="property-domains">
              {kind === "web" ? <Trans>Domains</Trans> : <Trans>Website</Trans>}
            </FieldLabel>
            <Input
              id="property-domains"
              dir="ltr"
              value={domains}
              placeholder="www.example.com"
              onChange={(e) => setDomains(e.target.value)}
            />
            <FieldDescription>
              {kind === "web" ? (
                <Trans>Separate several with spaces. *.example.com covers every subdomain.</Trans>
              ) : (
                <Trans>The app’s own website. Events from the app are not checked against it.</Trans>
              )}
            </FieldDescription>
          </Field>
          {inboxes.length > 0 && (
            <Field>
              <FieldLabel htmlFor="property-inbox">
                <Trans>Product</Trans>
              </FieldLabel>
              <PickSelect
                id="property-inbox"
                value={inbox}
                onChange={setInbox}
                options={[
                  [NO_INBOX, t`None, owners and admins only`],
                  ...inboxes.map((i): [string, string] => [i.id, i.name]),
                ]}
              />
              <FieldDescription>
                <Trans>Agents of this product can see the numbers.</Trans>
              </FieldDescription>
            </Field>
          )}
        </FieldGroup>
        <ErrorAlert error={create.error} />
        <SubmitRow
          submit={<Trans>Add and install</Trans>}
          busy={create.isPending}
          ready={!!name.trim() && hosts.length > 0}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
