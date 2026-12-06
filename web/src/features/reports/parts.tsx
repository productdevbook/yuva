import { Trans, useLingui } from "@lingui/react/macro"
import { useLocation } from "react-router"

import { ErrorLine, Stat, Stats } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import type { Views } from "@/components/shell/PlaceFrame"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

const PARTS = ["today", "trends", "ratings", "members"] as const
type ReportPart = (typeof PARTS)[number]

export function useReportParts(current: ReportPart): Views {
  const { t } = useLingui()
  const { search } = useLocation()
  const names = { today: t`Overview`, trends: t`Trends`, ratings: t`Ratings`, members: t`Members` }
  return {
    label: t`Support`,
    current,
    items: PARTS.map((k) => ({
      key: k,
      label: names[k],
      to: { pathname: `/reports/${k}`, search: k === "trends" || current === "trends" ? "" : search },
      testId: `report-tab-${k}`,
    })),
  }
}

export const headClass = "text-tiny leading-4 font-semibold tracking-wider text-faint uppercase"

export function SlaBar({ met, breached }: { met: number; breached: number }) {
  if (met + breached === 0) return null
  return (
    <span className="flex h-2 w-18 shrink-0 gap-0.5" aria-hidden>
      {met > 0 && <i className="block h-full rounded-s bg-ok" style={{ flexGrow: met, flexBasis: 0 }} />}
      {breached > 0 && (
        <i className="block h-full min-w-0.5 rounded-e bg-bad" style={{ flexGrow: breached, flexBasis: 0 }} />
      )}
    </span>
  )
}

export function LoadProblem({ error, onRetry, testId }: { error: unknown; onRetry: () => void; testId?: string }) {
  return (
    <EmptyView
      testId={testId}
      title={<ErrorLine error={error} />}
      action={
        <Button variant="line" size="bar" onClick={onRetry}>
          <Trans>Try again</Trans>
        </Button>
      }
    />
  )
}

export function ReportSkeleton({ tiles = 5, testId }: { tiles?: number; testId?: string }) {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" data-testid={testId}>
      <Stats>
        {Array.from({ length: tiles }, (_, i) => (
          <Stat key={i} value={<Skeleton className="my-1 h-6 w-16" />} label={<Skeleton className="h-3 w-20" />} />
        ))}
      </Stats>
      <Skeleton className="h-72 rounded-panel" />
    </div>
  )
}
