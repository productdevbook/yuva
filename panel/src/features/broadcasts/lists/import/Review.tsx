import { Plural, Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { REFUSALS, refused, useStartImport } from "@/features/broadcasts/importQueries"
import { Steps } from "@/features/broadcasts/lists/import/ImportState"
import { useImportText } from "@/features/broadcasts/lists/import/importText"
import { useNumber } from "@/features/broadcasts/numbers"
import type { ListImport, ListImportCounts } from "@/lib/api"

export function Counts({ rows, refusals }: { rows: [label: string, value: number][]; refusals?: ListImportCounts }) {
  const text = useImportText()
  const num = useNumber()
  const { t } = useLingui()
  const unknown = refusals?.unknown_tags ?? 0
  const untagged = refusals?.not_tagged ?? 0
  const all = [
    ...rows,
    ...(refusals ? REFUSALS.map((k): [string, number] => [text.refusal[k], refusals[k]]).filter(([, n]) => n > 0) : []),
    ...(untagged > 0
      ? [[t`Imported without tags, contact not visible to whoever started it`, untagged] as [string, number]]
      : []),
    ...(unknown > 0 ? [[t`Unknown tag names, ignored`, unknown] as [string, number]] : []),
  ]
  return (
    <div className="max-w-160 tabular-nums">
      <Facts end rows={all.map(([label, n]) => [label, num(n)])} />
      {unknown > 0 && (
        <p className="mt-2 text-sm text-muted-foreground">
          <Trans>Only tags that exist in Settings under People tags are added.</Trans>
        </p>
      )}
    </div>
  )
}

function FileLine({ imp }: { imp: ListImport }) {
  const text = useImportText()
  const num = useNumber()
  const rows = num(imp.rows_total)
  const encoding = imp.encoding ? text.encoding[imp.encoding] : ""
  const delimiter = imp.delimiter ? text.delimiter[imp.delimiter] : ""
  return encoding && delimiter ? (
    <Trans>
      {rows} rows, read as {encoding}, separated by {delimiter}.
    </Trans>
  ) : (
    <Trans>{rows} rows.</Trans>
  )
}

export function Review({
  listId,
  imp,
  actions,
}: {
  listId: string
  imp: ListImport
  actions?: { onBack: () => void; onCancel: () => void; cancelling: boolean }
}) {
  const { t } = useLingui()
  const start = useStartImport(listId, imp.id)
  const { counts, reconfirm } = imp
  const { valid } = counts
  const out = refused(counts)
  return (
    <div className="flex flex-col gap-5">
      <Steps step={3} />
      <h2 className="font-medium">
        <Trans>What the import will do</Trans>
      </h2>
      <Counts
        refusals={counts}
        rows={[
          [reconfirm ? t`New addresses that get a confirmation mail` : t`New subscribers added`, valid],
          [t`Already on the list, left as they are`, counts.existing],
        ]}
      />
      <div className="flex max-w-160 flex-col gap-2 text-sm text-muted-foreground">
        <p>
          <FileLine imp={imp} />{" "}
          {out > 0 && <Plural value={out} one="# row is left out." other="# rows are left out." />}
        </p>
        <p>
          {reconfirm ? (
            <Trans>
              No welcome mail is sent. Each new address waits for confirmation and joins after clicking the link in the
              mail.
            </Trans>
          ) : (
            <Trans>
              No welcome or confirmation mail is sent. Every subscription keeps the consent you declared and the import
              it came from.
            </Trans>
          )}
        </p>
      </div>
      <ErrorAlert error={start.error} />
      {actions ? (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => start.mutate()} disabled={start.isPending || valid === 0}>
            {start.isPending && <Spinner data-icon="inline-start" />}
            <Plural value={valid} one="Import # address" other="Import # addresses" />
          </Button>
          <Button variant="outline" onClick={actions.onBack}>
            <Trans>Back to columns</Trans>
          </Button>
          <Button variant="outline" onClick={actions.onCancel} disabled={actions.cancelling}>
            <Trans>Cancel import</Trans>
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          <Trans>Checked and waiting for an owner or admin to start it.</Trans>
        </p>
      )}
    </div>
  )
}
