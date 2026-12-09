import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { api, unwrap, type Inbox } from "@/lib/api"
import { formatDuration } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { addDays, browserZone, localParts } from "@/lib/zones"

export function ReplyTimeStat({ inbox, promise }: { inbox: Inbox; promise: number | null }) {
  const { i18n } = useLingui()
  const { workspaceId: ws } = useSession()
  const [range] = useState(() => {
    const timezone = browserZone()
    const to = localParts(timezone, new Date()).date
    return { timezone, to, from: addDays(to, -29) }
  })
  const query = { ...range, inbox_id: inbox.id, channel_kind: "chat" as const, metrics: ["first_reply" as const] }
  const p90 = useQuery({
    queryKey: [...keys.stats(ws), "report", "chat-reply-time", query],
    queryFn: () => unwrap(api.GET("/v1/reports", { params: { query } })),
    staleTime: 300_000,
  }).data?.totals.first_reply_p90_seconds
  if (p90 === undefined) return null
  const took = formatDuration(p90, i18n.locale)
  const name = inbox.name
  return (
    <p className="text-[13px] text-muted-foreground">
      <Trans>
        In the last 30 days, 90% of first chat replies in {name} went out within{" "}
        <strong className="font-medium text-foreground">{took}</strong>.
      </Trans>{" "}
      {promise !== null &&
        (p90 <= promise * 60 ? (
          <Trans>The reply time you show holds.</Trans>
        ) : (
          <Trans>That is slower than the reply time you show.</Trans>
        ))}
    </p>
  )
}
