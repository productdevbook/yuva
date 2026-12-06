import { Trans, useLingui } from "@lingui/react/macro"
import { FileUpIcon } from "lucide-react"
import { useRef, useState } from "react"

import { CopyText } from "@/components/CopyText"
import { SaveForm } from "@/components/SaveForm"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { AreaField, FieldRow, TextField } from "@/features/settings/inputs"
import { words } from "@/features/settings/workspace/OidcForm"
import { useSsoMutations } from "@/features/settings/workspace/ssoQueries"
import { useNow } from "@/hooks/use-now"
import type { SsoSettings } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { toast } from "@/lib/toast"

const SOON = 30 * 86_400_000

function Identity({ saml }: { saml: NonNullable<SsoSettings["saml"]> }) {
  const { i18n } = useLingui()
  const now = useNow(60_000)
  const fetched = saml.metadata_fetched_at ? formatDateTime(saml.metadata_fetched_at, i18n.locale) : ""
  const soon = saml.certificates.some((c) => new Date(c.not_after).getTime() - now <= SOON)
  return (
    <>
      <FieldRow id="saml-idp" label={<Trans>Your identity provider</Trans>}>
        <CopyText value={saml.entity_id} />
        <CopyText value={saml.sso_url} />
      </FieldRow>
      <p className="text-sm text-muted-foreground">
        {saml.metadata_url ? (
          fetched && <Trans>Last read {fetched}</Trans>
        ) : (
          <Trans>The metadata was pasted. Paste it again when your provider renews its certificate.</Trans>
        )}
      </p>
      {soon && (
        <Alert>
          <AlertDescription>
            <Trans>
              A signing certificate expires within 30 days. Sign-ins stop working when it does, unless your provider has
              published a newer one in its metadata.
            </Trans>
          </AlertDescription>
        </Alert>
      )}
      {saml.certificates.map((c) => {
        const from = formatDateTime(c.not_before, i18n.locale)
        const to = formatDateTime(c.not_after, i18n.locale)
        return (
          <FieldRow
            key={c.sha256}
            id={c.sha256}
            label={c.subject}
            hint={
              <Trans>
                Valid {from} to {to}
              </Trans>
            }
          >
            <CopyText value={c.sha256} />
          </FieldRow>
        )
      })}
    </>
  )
}

export function SamlForm({ sso }: { sso: SsoSettings }) {
  const { t } = useLingui()
  const { saveSaml } = useSsoMutations()
  const file = useRef<HTMLInputElement>(null)
  const s = sso.saml
  const sp = sso.saml_sp
  const [url, setUrl] = useState(s?.metadata_url ?? "")
  const [xml, setXml] = useState("")
  const [emailAttr, setEmailAttr] = useState(s?.email_attribute ?? "")
  const [groupsAttr, setGroupsAttr] = useState(s?.groups_attribute ?? "groups")
  const [groups, setGroups] = useState(s?.allowed_groups.join(", ") ?? "")
  const newUrl = url.trim() !== (s?.metadata_url ?? "")
  const changed =
    !!xml.trim() ||
    newUrl ||
    (!!s &&
      (emailAttr.trim() !== (s.email_attribute ?? "") ||
        groupsAttr.trim() !== s.groups_attribute ||
        words(groups).join(" ") !== s.allowed_groups.join(" ")))
  const warnings = saveSaml.data?.warnings ?? []
  return (
    <>
      <FieldRow
        id="saml-sp"
        label={<Trans>Your service provider details</Trans>}
        hint={<Trans>Paste these into your identity provider, or give it the metadata address.</Trans>}
      >
        {(
          [
            [t`Entity ID`, sp.entity_id],
            [t`ACS URL`, sp.acs_url],
            [t`Metadata URL`, sp.metadata_url],
            [t`NameID format`, sp.name_id_format],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">{label}</span>
            <CopyText value={value} />
          </div>
        ))}
      </FieldRow>
      <SaveForm
        changed={changed}
        ready={!!xml.trim() || !!url.trim() || !!s}
        saving={saveSaml.isPending}
        error={saveSaml.error}
        onSave={() =>
          saveSaml.mutate(
            {
              metadata_xml: xml.trim() || undefined,
              metadata_url: !xml.trim() && url.trim() && newUrl ? url.trim() : undefined,
              email_attribute: emailAttr.trim(),
              groups_attribute: groupsAttr.trim() || undefined,
              allowed_groups: words(groups),
            },
            {
              onSuccess: () => {
                setXml("")
                toast(t`Provider saved. Its metadata was read.`)
              },
            }
          )
        }
      >
        <TextField
          id="saml-url"
          label={<Trans>Metadata URL</Trans>}
          hint={<Trans>Preferred: Yuva reads it again when the provider rotates its certificate.</Trans>}
          type="url"
          placeholder="https://idp.example.com/metadata"
          value={url}
          onChange={setUrl}
        />
        <AreaField
          id="saml-xml"
          label={<Trans>Or paste the metadata</Trans>}
          hint={
            <Trans>For providers without a metadata address, such as Google Workspace. It replaces the address.</Trans>
          }
          rows={4}
          spellCheck={false}
          value={xml}
          onChange={setXml}
        />
        <input
          ref={file}
          type="file"
          hidden
          accept=".xml,text/xml,application/xml"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ""
            if (f) setXml(await f.text())
          }}
        />
        <Button type="button" variant="outline" className="self-start" onClick={() => file.current?.click()}>
          <FileUpIcon data-icon="inline-start" />
          <Trans>Upload a metadata file</Trans>
        </Button>
        <TextField
          id="saml-email"
          label={<Trans>E-mail attribute</Trans>}
          hint={<Trans>Leave empty when the NameID is the e-mail address.</Trans>}
          value={emailAttr}
          onChange={setEmailAttr}
        />
        <TextField
          id="saml-groups-attr"
          label={<Trans>Groups attribute</Trans>}
          hint={<Trans>The attribute that lists a person's groups.</Trans>}
          placeholder="groups"
          value={groupsAttr}
          onChange={setGroupsAttr}
        />
        <TextField
          id="saml-groups"
          label={<Trans>Allowed groups</Trans>}
          hint={<Trans>Separate with commas. Leave empty to let everyone in your domains sign in.</Trans>}
          value={groups}
          onChange={setGroups}
        />
      </SaveForm>
      {warnings.map((w) => (
        <Alert key={w}>
          <AlertDescription>{w}</AlertDescription>
        </Alert>
      ))}
      {s && <Identity saml={s} />}
    </>
  )
}
