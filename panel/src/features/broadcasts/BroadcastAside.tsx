import { Trans, useLingui } from "@lingui/react/macro"

import { Facts } from "@/components/Facts"
import { Side } from "@/components/Side"
import { BroadcastFacts } from "@/features/broadcasts/BroadcastFacts"
import { useDetails, type DetailKey } from "@/features/broadcasts/Details"
import { RateBar } from "@/features/broadcasts/sending/Rates"
import { useWorkspaceRates } from "@/features/broadcasts/sending/rateQueries"
import type { Broadcast } from "@/lib/api"

export const ASIDE_KEYS: DetailKey[] = ["lists", "from", "pace", "hours", "started", "finished"]
const PEOPLE_KEYS: DetailKey[] = ["created", "scheduled", "test"]

export function BroadcastAside({ b, all, rest }: { b: Broadcast; all?: boolean; rest?: boolean }) {
  const { t } = useLingui()
  const details = useDetails(b)
  const triggered = b.kind === "triggered"
  const rows = details.filter(([, , key]) => all || (key && ASIDE_KEYS.includes(key)))
  const people = details.filter(([, , key]) => key && PEOPLE_KEYS.includes(key))
  const c = b.counts
  const limits = useWorkspaceRates().data?.limits
  return (
    <>
      {rest ? null : triggered ? (
        rows.map(([label, value]) => (
          <Side key={label} title={label}>
            <div className="wrap-anywhere">{value}</div>
          </Side>
        ))
      ) : (
        <BroadcastFacts b={b} />
      )}
      {!triggered && people.length > 0 && (
        <Side title={t({ message: "Record", context: "broadcast facts" })}>
          <Facts rows={people.map(([label, value]) => [label, value])} />
        </Side>
      )}
      {limits && b.started_at && c.sent > 0 && (
        <Side title={<Trans>Pause limits</Trans>}>
          <RateBar label={t`Bounced`} count={c.bounced} of={c.sent} limit={limits.pause_bounce_rate} />
          <RateBar label={t`Reported as spam`} count={c.complained} of={c.sent} limit={limits.pause_complaint_rate} />
          <p className="text-xs text-muted-foreground">
            <Trans>A broadcast that reaches a limit pauses itself.</Trans>
          </p>
        </Side>
      )}
    </>
  )
}
