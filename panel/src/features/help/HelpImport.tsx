import { Trans, useLingui } from "@lingui/react/macro"
import { DownloadIcon } from "lucide-react"
import { useState } from "react"

import { DataTable } from "@/components/DataTable"
import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { useCancelHelpImport, useHelpImports } from "@/features/help/centerQueries"
import { ImportCounts } from "@/features/help/ImportCounts"
import { ImportDetail } from "@/features/help/ImportDetail"
import { running, SOURCE_NAMES, useImportText } from "@/features/help/importText"
import { StartImport } from "@/features/help/StartImport"
import { MoreButton } from "@/features/inbox/MoreButton"
import { SettingsFrame } from "@/features/public/SettingsFrame"
import type { HelpCenter } from "@/lib/api"
import { formatDateTime } from "@/lib/format"

export function HelpImport({ center, onBack }: { center: HelpCenter; onBack: () => void }) {
  const { t, i18n } = useLingui()
  const text = useImportText()
  const list = useHelpImports(center.id)
  const cancel = useCancelHelpImport(center.id)
  const [starting, setStarting] = useState(false)
  const [openId, setOpenId] = useState("")
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  const active = items.find(running)
  const past = items.filter((i) => i !== active)
  const open = items.find((i) => i.id === openId)
  const button = (
    <Button className="self-start" onClick={() => setStarting(true)}>
      <Trans>Import articles</Trans>
    </Button>
  )
  return (
    <SettingsFrame title={t`Import articles`} from={t`Help center`} onBack={onBack}>
      <ErrorAlert error={list.error ?? cancel.error} />
      {active ? (
        <section className="flex flex-col gap-4">
          <h2 className="font-semibold">
            {SOURCE_NAMES[active.source]} · {active.state === "queued" ? text.state.queued : text.phase[active.phase]}
          </h2>
          <Progress value={null} aria-label={t`Import progress`} />
          <ImportCounts item={active} />
          <Button
            variant="outline"
            className="self-start"
            disabled={cancel.isPending}
            onClick={() => cancel.mutate(active.id)}
          >
            <Trans>Cancel import</Trans>
          </Button>
        </section>
      ) : (
        past.length > 0 && button
      )}
      {list.data && items.length === 0 && (
        <EmptyPage
          icon={<DownloadIcon />}
          title={<Trans>Bring your articles along</Trans>}
          text={<Trans>From a Zendesk Guide or Help Scout Docs site, with translations and images, as drafts.</Trans>}
          action={button}
        />
      )}
      {past.length > 0 && (
        <DataTable
          label={t`Earlier imports`}
          rows={past}
          rowKey={(i) => i.id}
          columns={[
            {
              key: "source",
              head: t`Import`,
              text: true,
              cell: (i) => (
                <Button variant="link" className="px-0" onClick={() => setOpenId(i.id)}>
                  {SOURCE_NAMES[i.source]}
                </Button>
              ),
            },
            { key: "state", head: t`Status`, text: true, cell: (i) => text.state[i.state] },
            { key: "date", head: t`Started`, cell: (i) => formatDateTime(i.created_at, i18n.locale) },
          ]}
        />
      )}
      <MoreButton query={list} />
      {starting && <StartImport center={center} onClose={() => setStarting(false)} />}
      {open && <ImportDetail center={center} item={open} onClose={() => setOpenId("")} />}
    </SettingsFrame>
  )
}
