import { Trans, useLingui } from "@lingui/react/macro"
import { GaugeIcon } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import type { AnalyticsUsage } from "@/lib/api"

export function UsageNotice({ usage }: { usage?: AnalyticsUsage }) {
  const { i18n } = useLingui()
  if (!usage?.limit || (!usage.limit_reached_at && usage.events < usage.limit * 0.8)) return null
  const fmt = new Intl.NumberFormat(i18n.locale)
  const used = fmt.format(usage.events)
  const limit = fmt.format(usage.limit)
  return (
    <Alert variant={usage.limit_reached_at ? "destructive" : "default"}>
      <GaugeIcon />
      <AlertDescription>
        {usage.limit_reached_at ? (
          <Trans>
            This workspace reached its {limit} analytics events for this month. New events are dropped until the month
            ends.
          </Trans>
        ) : (
          <Trans>
            {used} of {limit} analytics events used this month. Events over the limit are dropped until the month ends.
          </Trans>
        )}
      </AlertDescription>
    </Alert>
  )
}
