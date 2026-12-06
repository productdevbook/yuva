import { Trans, useLingui } from "@lingui/react/macro"
import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { useNumber } from "@/features/broadcasts/numbers"
import { useMigrationErrors, useMigrationStep } from "@/features/migrations/queries"
import { useItemErrorText } from "@/features/migrations/text"
import type { Migration } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function Problems({ m }: { m: Migration }) {
  const { i18n } = useLingui()
  const num = useNumber()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const [open, setOpen] = useState(false)
  const errors = useMigrationErrors(m.id, open)
  const retry = useMigrationStep(m.id, "retry")
  const codeText = useItemErrorText()
  const total = m.counts.failed + m.counts.skipped
  const count = num(total)
  useEffect(() => {
    if (open) void qc.invalidateQueries({ queryKey: keys.migrationErrors(ws, m.id) })
  }, [total, open, qc, ws, m.id])
  if (total === 0) return null
  return (
    <SettingsPart title={<Trans>Skipped and failed ({count})</Trans>}>
      <div className="flex gap-2">
        {!open && (
          <Button variant="outline" onClick={() => setOpen(true)}>
            <Trans>Show</Trans>
          </Button>
        )}
        {m.counts.failed > 0 && m.actions.includes("retry") && (
          <Button variant="outline" disabled={retry.isPending} onClick={() => retry.mutate()}>
            <Trans>Retry failed items</Trans>
          </Button>
        )}
      </div>
      <ErrorAlert error={retry.error ?? errors.error} />
      {open && errors.isPending && <RowSkeletons count={3} />}
      {errors.data && (
        <ul className="text-sm">
          {errors.data.pages
            .flatMap((p) => p.items)
            .map((e) => (
              <li key={e.id} className="flex flex-col border-b py-2.5 last:border-b-0">
                <span className="truncate font-medium">{e.subject || <Trans>(no subject)</Trans>}</span>
                <span className="text-muted-foreground">{codeText(e.code) ?? e.detail}</span>
                <span className="truncate text-muted-foreground">
                  {[e.folder, e.item_date && formatDate(e.item_date, i18n.locale)].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
        </ul>
      )}
      {errors.hasNextPage && (
        <Button
          variant="outline"
          className="self-start"
          disabled={errors.isFetchingNextPage}
          onClick={() => void errors.fetchNextPage()}
        >
          <Trans>Show more</Trans>
        </Button>
      )}
    </SettingsPart>
  )
}
