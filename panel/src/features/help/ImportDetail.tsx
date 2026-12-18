import { Trans, useLingui } from "@lingui/react/macro"
import { DownloadIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { DataTable } from "@/components/DataTable"
import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { SettingsPart } from "@/components/SettingsPart"
import { SheetPage } from "@/components/SheetPage"
import { Button } from "@/components/ui/button"
import { useHelpImportRedirects } from "@/features/help/centerQueries"
import { ImportCounts } from "@/features/help/ImportCounts"
import { SOURCE_NAMES, useImportText } from "@/features/help/importText"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useGo } from "@/features/public/useGo"
import { api, type HelpCenter, type HelpImport } from "@/lib/api"
import { saveDownload } from "@/lib/download"
import { formatDateTime, useLanguageName } from "@/lib/format"

function Redirects({ center, item }: { center: HelpCenter; item: HelpImport }) {
  const { t } = useLingui()
  const list = useHelpImportRedirects(center.id, item.id)
  const [error, setError] = useState<unknown>(null)
  const download = () =>
    saveDownload(
      api.GET("/v1/help-centers/{centerId}/imports/{importId}/redirects.csv", {
        params: { path: { centerId: center.id, importId: item.id } },
        parseAs: "blob",
      }),
      `redirects-${item.id}.csv`
    ).catch(setError)
  return (
    <SettingsPart
      title={<Trans>Redirects</Trans>}
      text={
        <Trans>
          Set these up at the old address yourself. A new address answers “not found” until you publish the article.
        </Trans>
      }
    >
      <Button variant="outline" className="self-start" onClick={() => void download()}>
        <DownloadIcon data-icon="inline-start" />
        <Trans>Download as CSV</Trans>
      </Button>
      <ErrorAlert error={error ?? list.error} />
      <DataTable
        label={t`Redirects`}
        rows={list.data?.pages.flatMap((p) => p.items) ?? []}
        loading={list.isPending}
        rowKey={(r, i) => `${r.old_url}-${r.locale}-${i}`}
        columns={[
          {
            key: "old",
            head: t`Old address`,
            text: true,
            cell: (r) => (
              <span dir="ltr" title={r.old_url}>
                {r.old_url}
              </span>
            ),
          },
          {
            key: "new",
            head: t`New address`,
            text: true,
            cell: (r) => (
              <span dir="ltr" title={r.new_url}>
                {r.new_url}
              </span>
            ),
          },
          { key: "locale", head: t`Language`, text: true, cell: (r) => r.locale },
          { key: "state", head: t`Status`, text: true, cell: (r) => (r.published ? t`Published` : t`Draft`) },
        ]}
      />
      <MoreButton query={list} />
    </SettingsPart>
  )
}

export function ImportDetail({ center, item, onClose }: { center: HelpCenter; item: HelpImport; onClose: () => void }) {
  const { i18n } = useLingui()
  const { at } = useGo()
  const language = useLanguageName()
  const text = useImportText()
  const source = SOURCE_NAMES[item.source]
  const skipped = item.skipped_locales.map((l) => language(l)).join(", ")
  return (
    <SheetPage title={<Trans>Import from {source}</Trans>} onClose={onClose}>
      <p className="text-sm text-muted-foreground">
        {text.state[item.state]} · {formatDateTime(item.created_at, i18n.locale)}
      </p>
      <ErrorAlert error={item.error} />
      <ImportCounts item={item} />
      {skipped && (
        <p className="text-sm">
          <Trans>Not imported, because the help center does not offer them: {skipped}.</Trans>{" "}
          <Link to={at("/knowledge", { tab: "settings" })} className="underline underline-offset-4">
            <Trans>Add the languages in the settings, then import again.</Trans>
          </Link>
        </p>
      )}
      {item.counts.translations_created + item.counts.translations_updated > 0 && (
        <LinkButton variant="outline" className="self-start" to={at("/knowledge", { state: "draft" })}>
          <Trans>Open the drafts</Trans>
        </LinkButton>
      )}
      {item.redirects > 0 && <Redirects center={center} item={item} />}
    </SheetPage>
  )
}
