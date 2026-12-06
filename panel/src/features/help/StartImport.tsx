import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Choices } from "@/components/Choices"
import { PickSelect } from "@/components/PickSelect"
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { useMigrationSources, useStartHelpImport } from "@/features/help/centerQueries"
import { SOURCE_NAMES } from "@/features/help/importText"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { usePublicError } from "@/features/public/errors"
import type { HelpCenter, HelpImport } from "@/lib/api"
import { useLanguageName } from "@/lib/format"

export function StartImport({ center, onClose }: { center: HelpCenter; onClose: () => void }) {
  const { t } = useLingui()
  const language = useLanguageName()
  const errorText = usePublicError()
  const start = useStartHelpImport(center.id)
  const accounts = useMigrationSources().data ?? []
  const [source, setSource] = useState<HelpImport["source"]>("zendesk")
  const [picked, setPicked] = useState("")
  const [overwrite, setOverwrite] = useState(false)
  const [key, setKey] = useState("")
  const [site, setSite] = useState("")
  const [locale, setLocale] = useState(center.default_locale)
  const account = picked || accounts[0]?.id || ""
  return (
    <LinkForm
      title={<Trans>Import articles</Trans>}
      description={
        <Trans>Brings in the collections and articles of another help center as drafts. The source is only read.</Trans>
      }
      submit={<Trans>Start import</Trans>}
      ready={source === "zendesk" ? !!account : !!key.trim()}
      busy={start.isPending}
      error={errorText(start.error)}
      onClose={onClose}
      onSubmit={() =>
        start.mutate(
          source === "zendesk"
            ? { source, migration_id: account, overwrite_edited: overwrite }
            : {
                source,
                docs_api_key: key.trim(),
                site_id: site.trim() || undefined,
                locale,
                overwrite_edited: overwrite,
              },
          { onSuccess: onClose }
        )
      }
    >
      <Choices<HelpImport["source"]>
        label={t`Import from`}
        value={source}
        options={[
          ["zendesk", SOURCE_NAMES.zendesk],
          ["helpscout", SOURCE_NAMES.helpscout],
        ]}
        onChange={setSource}
      />
      {source === "zendesk" ? (
        accounts.length > 0 ? (
          <LinkField
            id="import-account"
            label={<Trans>Zendesk account</Trans>}
            hint={<Trans>The read-only sign-in of this migration is reused.</Trans>}
          >
            <PickSelect
              id="import-account"
              value={account}
              options={accounts.map((m) => [m.id, m.source_address])}
              onChange={setPicked}
            />
          </LinkField>
        ) : (
          <FieldDescription>
            <Trans>
              No Zendesk account is signed in. An owner or admin starts a Zendesk migration first; its read-only access
              is reused here.
            </Trans>
          </FieldDescription>
        )
      ) : (
        <>
          <LinkField
            id="import-key"
            label={<Trans>Docs API key</Trans>}
            hint={<Trans>In Help Scout, open Your Profile, then API Keys. It is deleted when the import ends.</Trans>}
          >
            <Input
              id="import-key"
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </LinkField>
          <LinkField
            id="import-site"
            label={<Trans>Docs site (optional)</Trans>}
            hint={<Trans>Leave empty to read every site.</Trans>}
          >
            <Input id="import-site" value={site} spellCheck={false} onChange={(e) => setSite(e.target.value)} />
          </LinkField>
          {center.locales.length > 1 && (
            <LinkField id="import-locale" label={<Trans>Language of the articles</Trans>}>
              <PickSelect
                id="import-locale"
                value={locale}
                options={center.locales.map((l) => [l, language(l)])}
                onChange={setLocale}
              />
            </LinkField>
          )}
        </>
      )}
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor="import-overwrite">
            <Trans>Overwrite edited drafts</Trans>
          </FieldLabel>
          <FieldDescription>
            <Trans>Off, a draft you edited since the last import is kept.</Trans>
          </FieldDescription>
        </FieldContent>
        <Switch id="import-overwrite" checked={overwrite} onCheckedChange={setOverwrite} />
      </Field>
    </LinkForm>
  )
}
