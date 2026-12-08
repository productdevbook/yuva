import { Trans } from "@lingui/react/macro"

import { Dot } from "@/components/SettingsBlocks"
import type { MemberAddress } from "@/lib/api"

export function AddressState({ address: a }: { address: MemberAddress }) {
  return a.verified ? (
    <Dot tone="good">
      <Trans>Verified</Trans>
    </Dot>
  ) : a.verification === "approval" ? (
    <Dot tone="warn">
      <Trans>Waiting for approval</Trans>
    </Dot>
  ) : (
    <Dot tone="warn">
      <Trans>Waiting for the code</Trans>
    </Dot>
  )
}
