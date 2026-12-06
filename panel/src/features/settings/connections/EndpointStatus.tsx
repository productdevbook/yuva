import { Trans } from "@lingui/react/macro"

import { Badge } from "@/components/ui/badge"
import type { WebhookEndpoint } from "@/lib/api"

export function EndpointStatus({ e }: { e: WebhookEndpoint }) {
  if (!e.enabled)
    return (
      <Badge variant="outline" className={e.disabled_reason ? "text-late" : undefined}>
        {e.disabled_reason ? <Trans>Turned off by Yuva</Trans> : <Trans>Off</Trans>}
      </Badge>
    )
  return (
    <Badge variant="outline" className={e.failing_since ? "text-late" : undefined}>
      {e.failing_since ? <Trans>Failing</Trans> : <Trans>On</Trans>}
    </Badge>
  )
}
