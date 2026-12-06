import { Trans, useLingui } from "@lingui/react/macro"
import { HistoryIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { todayIso, useView } from "@/features/analytics/state"
import { ApiError } from "@/lib/api"
import { formatDate } from "@/lib/format"

export function QueryProblem({ error }: { error: unknown }) {
  const { i18n } = useLingui()
  const { setRange } = useView()
  if (error instanceof ApiError && error.code === "needs_raw_window") {
    const from = (error.body as { raw_window_from?: string } | undefined)?.raw_window_from
    const day = from ? formatDate(`${from}T12:00:00Z`, i18n.locale) : ""
    return (
      <Alert>
        <HistoryIcon />
        <AlertDescription>
          {from ? (
            <Trans>
              These filters need the detailed records, which are kept since {day}. Earlier days only have totals per
              page, source, place and device.
            </Trans>
          ) : (
            <Trans>These filters need detailed records that are no longer kept for this range.</Trans>
          )}
        </AlertDescription>
        {from && (
          <AlertAction>
            <Button variant="outline" size="xs" onClick={() => setRange({ from, to: todayIso() })}>
              <Trans>Show from {day}</Trans>
            </Button>
          </AlertAction>
        )}
      </Alert>
    )
  }
  if (error instanceof ApiError && error.code === "range_too_large")
    return (
      <Alert>
        <HistoryIcon />
        <AlertDescription>
          <Trans>A range can be at most 400 days long. Pick a shorter one.</Trans>
        </AlertDescription>
      </Alert>
    )
  return <ErrorAlert error={error} />
}
