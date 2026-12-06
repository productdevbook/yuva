import { Trans } from "@lingui/react/macro"
import { CircleCheckIcon, ClockIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import type { MemberAddress } from "@/lib/api"

export function AddressState({ address: a }: { address: MemberAddress }) {
  return (
    <Badge variant="outline">
      {a.verified ? <CircleCheckIcon className="text-good" /> : <ClockIcon className="text-warn" />}
      {a.verified ? (
        <Trans>Verified</Trans>
      ) : a.verification === "approval" ? (
        <Trans>Waiting for approval</Trans>
      ) : (
        <Trans>Waiting for the code</Trans>
      )}
    </Badge>
  )
}
