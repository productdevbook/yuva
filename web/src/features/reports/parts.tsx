import { Trans } from "@lingui/react/macro"
import { createContext, useContext } from "react"
import { createPortal } from "react-dom"

import { ErrorLine, Stat, Stats } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

type Slots = { toolbar: HTMLElement | null; actions: HTMLElement | null }

export const SlotsContext = createContext<Slots>({ toolbar: null, actions: null })

export function ToolbarPortal({ children }: { children: React.ReactNode }) {
  const { toolbar } = useContext(SlotsContext)
  return toolbar ? createPortal(children, toolbar) : null
}

export function ActionsPortal({ children }: { children: React.ReactNode }) {
  const { actions } = useContext(SlotsContext)
  return actions ? createPortal(children, actions) : null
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
