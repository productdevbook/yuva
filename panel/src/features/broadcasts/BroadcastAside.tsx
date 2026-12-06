import { Trans } from "@lingui/react/macro"

import { Facts } from "@/components/Facts"
import { Side } from "@/components/Side"
import { useDetails, type DetailKey } from "@/features/broadcasts/Details"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { addressOf } from "@/features/broadcasts/sender"
import type { Broadcast } from "@/lib/api"

export const ASIDE_KEYS: DetailKey[] = ["lists", "from", "pace", "hours", "started", "finished"]

export function BroadcastAside({ b }: { b: Broadcast }) {
  const rows = useDetails(b)
  const value = (key: DetailKey) => rows.find((r) => r[2] === key)?.[1]
  const lists = value("lists")
  const channel = useInboxChannels(b.inbox_id).data?.find((c) => c.id === b.channel_id)
  const address = channel && addressOf(channel)
  const schedule = rows.filter(([, , key]) => key && key !== "lists" && key !== "from")
  return (
    <>
      {lists && (
        <Side title={<Trans>Lists</Trans>}>
          <div className="wrap-anywhere">{lists}</div>
        </Side>
      )}
      {channel && (
        <Side title={<Trans>Sender</Trans>}>
          <p className="flex flex-col">
            <span className="font-medium wrap-anywhere">{channel.name}</span>
            {address && <span className="text-muted-foreground wrap-anywhere">{address}</span>}
          </p>
        </Side>
      )}
      {schedule.length > 0 && (
        <Side title={<Trans>Schedule</Trans>}>
          <Facts rows={schedule.map(([label, v]) => [label, v] as [string, React.ReactNode])} />
        </Side>
      )}
    </>
  )
}
