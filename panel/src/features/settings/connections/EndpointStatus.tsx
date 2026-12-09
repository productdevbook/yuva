import { Trans } from "@lingui/react/macro"

import { Dot } from "@/components/SettingsBlocks"
import type { WebhookEndpoint } from "@/lib/api"

export function EndpointStatus({ e }: { e: WebhookEndpoint }) {
  if (!e.enabled)
    return e.disabled_reason ? (
      <Dot tone="late">
        <Trans>Turned off by Yuva</Trans>
      </Dot>
    ) : (
      <Dot tone="muted">
        <Trans>Off</Trans>
      </Dot>
    )
  return e.failing_since ? (
    <Dot tone="late">
      <Trans>Failing</Trans>
    </Dot>
  ) : (
    <Dot tone="good">
      <Trans>On</Trans>
    </Dot>
  )
}
