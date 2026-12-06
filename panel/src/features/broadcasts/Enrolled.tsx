import { Trans, useLingui } from "@lingui/react/macro"

import { Facts } from "@/components/Facts"
import { useNumber } from "@/features/broadcasts/numbers"
import { Part } from "@/features/broadcasts/ReportParts"
import type { Broadcast } from "@/lib/api"
import { useEnumText } from "@/lib/enums"

export function Enrolled({ b }: { b: Broadcast }) {
  const { t } = useLingui()
  const num = useNumber()
  const text = useEnumText()
  const labels: Record<string, string> = { ...text.skipReason, ...text.triggeredSkip }
  const { enrolled = 0, waiting = 0, recipients, skipped } = b.counts
  return (
    <Part title={<Trans>People</Trans>} text={<Trans>Everyone who signed in while it was running, once each.</Trans>}>
      <div className="max-w-md">
        <Facts
          end
          rows={[
            [t`counted so far`, num(enrolled)],
            [t`waiting for their time`, num(waiting)],
            [t`mail made`, num(recipients)],
            ...Object.entries(skipped)
              .filter(([, n]) => (n ?? 0) > 0)
              .map(([reason, n]): [string, string] => [labels[reason] ?? reason, num(n ?? 0)]),
          ]}
        />
      </div>
    </Part>
  )
}
