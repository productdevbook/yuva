import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"

import { formatShort } from "@/lib/format"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import type { Broadcast, WorkspaceBroadcastRateLimits } from "@/lib/api"
import { cn } from "@/lib/utils"

export function RateBar({
  label,
  count,
  of,
  limit,
  note,
}: {
  label: React.ReactNode
  count: number
  of: number
  limit: number
  note?: React.ReactNode
}) {
  const percent = usePercent()
  const share = of > 0 ? count / of : 0
  const fill = Math.min(1, share / limit)
  const over = share >= limit
  return (
    <div className="flex flex-col gap-1 text-sm">
      <span className="flex items-baseline justify-between gap-3">
        <span>{label}</span>
        <span className="tabular-nums">
          <span className={cn("font-medium", over && "text-late")}>{percent(share)}</span>
          <span className="text-muted-foreground"> / {percent(limit)}</span>
        </span>
      </span>
      <span aria-hidden className="relative block h-1.5 w-full rounded-full bg-muted">
        <span
          className={cn("absolute inset-y-0 start-0 rounded-full", over ? "bg-late" : "bg-good")}
          style={{ width: `${Math.max(fill * 100, share > 0 ? 2 : 0)}%` }}
        />
        <span className="absolute -inset-y-0.5 end-0 w-0.5 rounded-full bg-foreground" />
      </span>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </div>
  )
}

export function BroadcastRates({ b, limits }: { b: Broadcast; limits: WorkspaceBroadcastRateLimits }) {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const c = b.counts
  const when = b.finished_at ?? b.started_at
  const recipients = num(c.recipients)
  return (
    <div className="flex flex-col gap-3">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-medium" dir="auto">
          {b.name}
        </span>
        <span className="text-xs text-muted-foreground">
          {when && `${formatShort(when, i18n.locale)} · `}
          <Trans>{recipients} recipients</Trans>
        </span>
      </p>
      <RateBar
        label={t`Bounced`}
        count={c.bounced}
        of={c.sent}
        limit={limits.pause_bounce_rate}
        note={plural(c.bounced, { one: "# mail", other: "# mails" })}
      />
      <RateBar
        label={t`Reported as spam`}
        count={c.complained}
        of={c.sent}
        limit={limits.pause_complaint_rate}
        note={plural(c.complained, { one: "# person", other: "# people" })}
      />
    </div>
  )
}
