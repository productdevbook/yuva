import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { MailFrame } from "@/components/mail/MailFrame"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useRender, useVersionDetail, useVersions } from "@/features/designs/designQueries"
import type { EmailDesignVersion } from "@/lib/api"
import { formatDateTime, formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"
import { useMemberMap } from "@/lib/workspace"

function useReasonText(): Record<EmailDesignVersion["reason"], string> {
  const { t } = useLingui()
  return {
    autosave: t`Saved while editing`,
    manual: t`Saved by hand`,
    test: t`Sent as a test`,
    scheduled: t`Scheduled to send`,
    restored: t`Restored`,
    conflict: t`Kept from a conflict`,
  }
}

export function Versions({
  designId,
  inboxId,
  current,
  restoring,
  error,
  onRestore,
}: {
  designId: string
  inboxId?: string
  current: number
  restoring: boolean
  error: unknown
  onRestore: (version: number) => void
}) {
  const { t, i18n } = useLingui()
  const versions = useVersions(designId, true)
  const members = useMemberMap()
  const reason = useReasonText()
  const [chosen, setChosen] = useState<number | null>(null)
  const detail = useVersionDetail(designId, chosen)
  const render = useRender(detail.data ? { document: detail.data.document, inbox_id: inboxId } : null)
  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className="text-muted-foreground">
        <Trans>
          A version is kept at most every ten minutes while you edit, when you save by hand, when you restore one and
          when someone else's save wins a conflict. The newest 50 stay.
        </Trans>
      </p>
      <ErrorAlert error={versions.error} />
      {versions.isPending && <RowSkeletons count={4} />}
      {versions.data?.length === 0 && (
        <p>
          <Trans>No versions yet. One is kept after ten minutes of editing.</Trans>
        </p>
      )}
      <ul className="flex flex-col">
        {versions.data?.map((v) => {
          const who = v.member_id ? members.get(v.member_id)?.name : undefined
          return (
            <li key={v.version} className="border-b last:border-b-0">
              <button
                type="button"
                aria-pressed={chosen === v.version}
                title={formatDateTime(v.created_at, i18n.locale)}
                className={cn(
                  "flex w-full flex-col px-2 py-2 text-start outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                  chosen === v.version && "bg-muted"
                )}
                onClick={() => setChosen(v.version)}
              >
                <span className="flex w-full items-center justify-between gap-2 font-medium">
                  {formatRelative(v.created_at, i18n.locale)}
                  {v.version === current && (
                    <Badge variant="secondary">
                      <Trans>Current</Trans>
                    </Badge>
                  )}
                </span>
                <span className="text-muted-foreground">{[reason[v.reason], who].filter(Boolean).join(" · ")}</span>
              </button>
              {chosen === v.version && (
                <div className="flex flex-col gap-3 p-2">
                  <p className="text-muted-foreground">
                    <Trans>Restoring saves this version as the newest one. You can undo it.</Trans>
                  </p>
                  <Button
                    size="sm"
                    className="self-start"
                    disabled={!detail.data || restoring}
                    onClick={() => onRestore(v.version)}
                  >
                    <Trans>Restore</Trans>
                  </Button>
                  <ErrorAlert error={error ?? detail.error ?? render.error} />
                  {render.data ? (
                    <div inert className="h-80 overflow-hidden rounded-md border">
                      <div style={{ width: 600, zoom: 0.4 }}>
                        <MailFrame html={render.data.html} width={600} title={t`Preview`} />
                      </div>
                    </div>
                  ) : (
                    !detail.error && !render.error && <Skeleton className="h-80 w-full" />
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
