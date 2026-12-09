import { Trans, useLingui } from "@lingui/react/macro"

import { DataTable } from "@/components/DataTable"
import { useAnalyticsText } from "@/features/analytics/text"
import type { AnalyticsFunnelReport } from "@/lib/api"

const SMALL = 0.05

export function FunnelDevices({ report }: { report: AnalyticsFunnelReport }) {
  const { t, i18n } = useLingui()
  const text = useAnalyticsText()
  const devices = report.devices ?? []
  const total = report.steps[0]?.visitors ?? 0
  const first = (d: (typeof devices)[number]) => d.steps[0]?.visitors ?? 0
  const shown = devices.filter((d) => first(d) >= total * SMALL)
  if (shown.length < 2) return null
  const left = devices.filter((d) => !shown.includes(d))
  const n = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 1 })
  const name = (device: string) => text.device[device] ?? t`Other`
  const leftText = left.map((d) => `${name(d.device)} ${n.format(first(d))}`).join(", ")
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-medium">
        <Trans>By device</Trans>
      </h3>
      <p className="text-[13px] text-muted-foreground">
        <Trans>The share of each device’s visitors at the first step who reached each step.</Trans>{" "}
        {left.length > 0 && <Trans>Not shown on their own: {leftText}.</Trans>}
      </p>
      <DataTable
        label={t`By device`}
        rows={report.steps.map((s, i) => ({ s, i }))}
        rowKey={(r) => r.s.goal_id}
        columns={[
          {
            key: "step",
            head: t`Step`,
            text: true,
            cell: (r) => `${r.i + 1}. ${r.s.name}`,
          },
          ...shown.map((d) => {
            const visitors = n.format(first(d))
            const device = name(d.device)
            return {
              key: d.device,
              head: t`${device}, ${visitors} visitors`,
              cell: (r: { s: { goal_id: string }; i: number }) => {
                const step = d.steps.find((x) => x.goal_id === r.s.goal_id)
                return step ? percent.format(step.conversion_rate / 100) : "—"
              },
            }
          }),
        ]}
      />
    </section>
  )
}
