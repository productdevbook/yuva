import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { DownloadIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SelectList } from "@/components/SelectList"
import { SettingsPart } from "@/components/SettingsPart"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { exportDownloadUrl, useExportActions, useExports } from "@/features/analytics/queries"
import { NewExport } from "@/features/analytics/settings/NewExport"
import type { AnalyticsExport, AnalyticsExportKind, AnalyticsProperty } from "@/lib/api"
import { formatBytes, formatDate, formatDateTime } from "@/lib/format"
import { useSession } from "@/lib/session"

function Details({ e }: { e: AnalyticsExport }) {
  const { t, i18n } = useLingui()
  const day = (d: string) => formatDate(`${d}T12:00:00Z`, i18n.locale)
  const expires = formatDateTime(e.expires_at, i18n.locale)
  const failure: Record<string, string> = {
    too_large: t`The file would be larger than 1 GiB. Export a shorter range.`,
    needs_raw_window: t`The range is outside the detailed records.`,
    invalid_query: t`The query could not be run.`,
  }
  return (
    <span className="flex flex-col gap-1 whitespace-normal">
      <span>
        {day(e.from)} – {day(e.to)}
        {e.status === "done" && (
          <>
            {" · "}
            <Plural value={e.rows} one="# row" other="# rows" />
            {` · ${formatBytes(e.size_bytes, i18n.locale)} · `}
            <Trans>deleted {expires}</Trans>
          </>
        )}
      </span>
      {e.status === "failed" && (
        <span className="text-destructive">
          {failure[(e.error ?? "").split(":")[0]] ?? t`The export failed on the server.`}
        </span>
      )}
      {e.status === "running" && (
        <Progress value={Math.round(e.progress)} aria-label={t`Export progress`} className="max-w-sm" />
      )}
    </span>
  )
}

export function Exports({ p }: { p: AnalyticsProperty }) {
  const { t } = useLingui()
  const { workspaceId } = useSession()
  const list = useExports(p.id)
  const { remove } = useExportActions(p.id)
  const items = list.data ?? []
  const kinds: Record<AnalyticsExportKind, string> = {
    view: t`Current view`,
    daily: t`Day by day`,
    raw: t`Raw events`,
  }
  return (
    <SettingsPart
      title={<Trans>Export</Trans>}
      text={<Trans>Files are made in the background and deleted seven days later.</Trans>}
    >
      <NewExport p={p} />
      <ErrorAlert error={list.error} />
      {items.length > 0 && (
        <SelectList
          label={t`Exports`}
          rows={items.map((e) => ({
            id: e.id,
            name: `${kinds[e.kind]} · ${e.format.toUpperCase()}`,
            text: <Details e={e} />,
            end:
              e.status === "done" ? (
                <Button
                  variant="outline"
                  size="sm"
                  nativeButton={false}
                  render={<a href={exportDownloadUrl(e.property_id, e.id, workspaceId)} download={e.file_name} />}
                >
                  <DownloadIcon data-icon="inline-start" />
                  <Trans>Download</Trans>
                </Button>
              ) : e.status === "failed" ? (
                <Badge variant="destructive">
                  <Trans>Failed</Trans>
                </Badge>
              ) : (
                <Badge variant="outline">
                  {e.status === "running" ? <Trans>Running</Trans> : <Trans>Waiting</Trans>}
                </Badge>
              ),
          }))}
          remove={{ description: <Trans>The files are gone for everyone.</Trans>, run: remove.mutateAsync }}
        />
      )}
    </SettingsPart>
  )
}
