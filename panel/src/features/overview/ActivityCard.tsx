import { Trans, useLingui } from "@lingui/react/macro"
import { Suspense } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import type { Home } from "@/features/overview/data"
import { lazy } from "@/lib/lazy"
import { cn } from "@/lib/utils"

const ActivityChart = lazy(() =>
  import("@/features/overview/ActivityChart").then((m) => ({ default: m.ActivityChart }))
)

export function ActivityCard({ activity, wide }: { activity: Home["activity"]; wide: boolean }) {
  const { i18n } = useLingui()
  const number = new Intl.NumberFormat(i18n.locale)
  const came = number.format(activity.conversations)
  const finished = number.format(activity.closed)
  return (
    <section className={cn("flex min-w-0 flex-col gap-4 border-t pt-5", wide ? "xl:col-span-5" : "xl:col-span-3")}>
      <header className="flex flex-col gap-0.5">
        <h2 className="text-base font-medium">
          <Trans>Are we keeping up?</Trans>
        </h2>
        <p className="text-sm text-muted-foreground">
          <Trans>
            Last 14 days: {came} came in, {finished} finished
          </Trans>
        </p>
      </header>
      <Suspense fallback={<Skeleton className="h-60 w-full" />}>
        <ActivityChart days={activity.days} />
      </Suspense>
    </section>
  )
}
