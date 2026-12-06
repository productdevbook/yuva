import { useLingui } from "@lingui/react/macro"

import { Change } from "@/components/Change"
import { Spark } from "@/components/Spark"
import { change, present, rate, visitorsOf, type Home } from "@/features/overview/data"
import { formatSpan } from "@/lib/format"

type Figure = { label: string; value: string; change?: number; goodDown?: boolean; trend: number[] }

function useFigures({ activity, analytics }: Home) {
  const { t, i18n } = useLingui()
  const { previous, days } = activity
  const reply = activity.median_first_reply_seconds
  const happy = rate(activity)
  const happyBefore = rate(previous)
  const visitors = visitorsOf(analytics?.properties ?? [])
  const figures: Figure[] = []
  if (reply !== undefined)
    figures.push({
      label: t`First reply`,
      value: formatSpan(reply, i18n.locale),
      change: change(reply, previous.median_first_reply_seconds),
      goodDown: true,
      trend: present(days.map((d) => d.median_first_reply_seconds)),
    })
  if (happy !== undefined)
    figures.push({
      label: t`Satisfaction`,
      value: new Intl.NumberFormat(i18n.locale, { style: "percent" }).format(happy),
      change: happyBefore === undefined ? undefined : happy - happyBefore,
      trend: present(days.map(rate)),
    })
  if (visitors)
    figures.push({
      label: t`Visitors today`,
      value: new Intl.NumberFormat(i18n.locale, { notation: "compact", maximumFractionDigits: 1 }).format(
        visitors.today
      ),
      trend: visitors.days,
    })
  return figures
}

export function Figures({ home }: { home: Home }) {
  const { t } = useLingui()
  const figures = useFigures(home)
  if (figures.length === 0) return null
  return (
    <dl className="grid max-w-3xl grid-cols-3 gap-4 sm:gap-8">
      {figures.map((f) => (
        <div key={f.label} className="grid content-start gap-1">
          <dt className="text-sm text-muted-foreground">{f.label}</dt>
          <dd className="text-xl font-semibold whitespace-nowrap tabular-nums">{f.value}</dd>
          <dd className="flex items-center justify-between gap-3">
            <Change
              value={Math.round((f.change ?? 0) * 100) / 100}
              goodDown={f.goodDown}
              title={t`Includes today so far; the days it is compared with are whole`}
            />
            <Spark data={f.trend} className="ms-auto hidden w-20 sm:block" />
          </dd>
        </div>
      ))}
    </dl>
  )
}
