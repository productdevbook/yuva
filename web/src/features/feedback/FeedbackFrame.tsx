import { useLingui } from "@lingui/react/macro"

import { FilterChips, type ActiveFilter } from "@/components/shell/FilterChips"
import { PageHeader, type Crumb, type PrimaryAction } from "@/components/shell/PageHeader"
import { ViewTabs } from "@/components/shell/ViewTabs"
import { useCounts } from "@/features/inbox/queries"
import { cn } from "@/lib/utils"

type FeedbackView = "feedback" | "roadmap"

export function FeedbackShell({
  view,
  product,
  scope,
  crumbs,
  filter,
  actions,
  primary,
  tools,
  chips,
  onClearChips,
  roadmapCount,
  scrollRef,
  testId,
  className,
  children,
}: {
  view: FeedbackView
  product?: React.ReactNode
  scope?: React.ReactNode
  crumbs?: Crumb[]
  filter?: React.ReactNode
  actions?: React.ReactNode
  primary?: PrimaryAction
  tools?: React.ReactNode
  chips?: ActiveFilter[]
  onClearChips?: () => void
  roadmapCount?: number
  scrollRef?: React.Ref<HTMLDivElement>
  testId?: string
  className?: string
  children: React.ReactNode
}) {
  const { t } = useLingui()
  const feedback = Number(useCounts().data?.feedback ?? 0)
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid={testId}>
      <PageHeader
        product={product}
        crumbs={crumbs ?? [{ label: view === "roadmap" ? t`Roadmap` : t`Feedback` }]}
        filter={filter}
        actions={actions}
        primary={primary}
        testId={view === "roadmap" ? "roadmap-head" : "feedback-head"}
      />
      <ViewTabs
        current={view}
        label={t`Feedback and roadmap`}
        tabs={[
          { key: "feedback", label: t`Feedback`, to: "/feedback", count: feedback, testId: "feedback-nav" },
          { key: "roadmap", label: t`Roadmap`, to: "/board", count: roadmapCount, testId: "roadmap-nav" },
        ]}
      >
        {scope}
        {tools}
      </ViewTabs>
      {chips && <FilterChips filters={chips} onClear={onClearChips} />}
      <div
        ref={scrollRef}
        className={cn("pb-page flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto", className)}
      >
        {children}
      </div>
    </div>
  )
}
