import { Trans, useLingui } from "@lingui/react/macro"

import { Meter } from "@/features/broadcasts/Box"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import { Part } from "@/features/broadcasts/ReportParts"
import type { Broadcast } from "@/lib/api"
import { useEnumText } from "@/lib/enums"

export function Enrolled({ b }: { b: Broadcast }) {
  const { t } = useLingui()
  const num = useNumber()
  const percent = usePercent()
  const text = useEnumText()
  const labels: Record<string, string> = { ...text.skipReason, ...text.triggeredSkip }
  const { enrolled = 0, waiting = 0, sent, skipped } = b.counts
  const reasons = Object.entries(skipped)
    .map(([reason, n]) => [reason, n ?? 0] as const)
    .filter(([, n]) => n > 0)
    .toSorted((a, z) => z[1] - a[1])
  const left = reasons.reduce((n, [, v]) => n + v, 0)
  const most = Math.max(1, ...reasons.map(([, n]) => n))
  const counted = num(enrolled)
  const out = num(left)
  const share = (n: number) => (enrolled > 0 ? percent(n / enrolled) : "")
  const parts = [
    { key: "sent", label: t({ message: "Sent", context: "broadcast state" }), n: sent, color: "bg-chart-1" },
    { key: "skipped", label: t`Skipped`, n: left, color: "bg-chart-3" },
    { key: "waiting", label: t`Waiting`, n: waiting, color: "bg-chart-1/40" },
  ]
  return (
    <Part
      title={<Trans>Skipped</Trans>}
      text={
        <Trans>
          Of {counted} people counted, {out} were skipped when their mail was due.
        </Trans>
      }
    >
      <div className="flex flex-col gap-4 px-4 pb-4">
        {enrolled > 0 && (
          <div className="flex flex-col gap-2">
            <span aria-hidden className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full">
              {parts.map((p) => p.n > 0 && <span key={p.key} className={p.color} style={{ flexGrow: p.n }} />)}
            </span>
            <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {parts.map((p) => (
                <span key={p.key} className="flex items-center gap-1.5">
                  <span aria-hidden className={`size-2 rounded-xs ${p.color}`} />
                  {p.label} <strong className="font-medium text-foreground tabular-nums">{num(p.n)}</strong>{" "}
                  {share(p.n)}
                </span>
              ))}
            </span>
          </div>
        )}
        {reasons.length > 0 && (
          <ul className="flex flex-col gap-2 text-sm">
            {reasons.map(([reason, n]) => (
              <li key={reason} className="grid grid-cols-[minmax(0,1fr)_minmax(0,40%)_3rem] items-center gap-3">
                <span className="truncate">{labels[reason] ?? reason}</span>
                <Meter value={n} limit={most} />
                <span className="text-end tabular-nums">{num(n)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Part>
  )
}
