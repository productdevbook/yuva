import { useLingui } from "@lingui/react/macro"
import type { To } from "react-router"

import { DetailLayout } from "@/components/common/DetailLayout"
import { ProductScopeCrumb, useProductScope } from "@/components/common/ProductFilter"
import { PropertiesPanel } from "@/components/common/PropertiesPanel"
import { FilterChips, type ActiveFilter } from "@/components/shell/FilterChips"
import { PageHeader, type Crumb, type PrimaryAction } from "@/components/shell/PageHeader"
import { ViewTabs } from "@/components/shell/ViewTabs"
import { usePagesMonitors } from "@/features/status/queries"
import { useScopeIncidents, useStatusScope } from "@/features/status/scope"
import { isClosed } from "@/features/status/text"
import { cn } from "@/lib/utils"

function useStatusCounts() {
  const { items } = useStatusScope()
  const incidents = useScopeIncidents(items)
  const monitors = usePagesMonitors(items.map((p) => p.id))
  const live = incidents.data.filter((i) => !isClosed(i))
  return {
    pages: items.length,
    active: incidents.isPending ? undefined : live.filter((i) => i.state !== "scheduled").length,
    scheduled: incidents.isPending ? undefined : live.filter((i) => i.state === "scheduled").length,
    monitors: monitors.isPending ? undefined : monitors.data.length,
    down: monitors.data.filter((m) => m.state === "down" && !m.paused).length,
  }
}

type StatusView = "pages" | "incidents" | "monitors"

export function useScopedLink() {
  const { chosen } = useProductScope()
  return (pathname: string) => ({ pathname, search: chosen ? `?inbox=${chosen}` : "" })
}

function StatusViews({ current, children }: { current: StatusView | ""; children?: React.ReactNode }) {
  const { t } = useLingui()
  const counts = useStatusCounts()
  const link = useScopedLink()
  return (
    <ViewTabs
      current={current}
      label={t`Status`}
      tabs={[
        { key: "pages", label: t`Pages`, to: link("/status"), count: counts.pages, testId: "status-nav-overview" },
        {
          key: "incidents",
          label: t`Incidents`,
          to: link("/incidents"),
          count: counts.active,
          testId: "status-nav-incidents",
        },
        {
          key: "monitors",
          label: t`Monitors`,
          to: link("/monitors"),
          count: counts.down || counts.monitors,
          testId: "status-nav-monitors",
        },
      ]}
    >
      {children}
    </ViewTabs>
  )
}

export function StatusShell({
  view,
  crumbs,
  filter,
  actions,
  primary,
  tabs,
  tools,
  chips,
  onClearChips,
  scrollRef,
  testId,
  className,
  children,
}: {
  view: StatusView | ""
  crumbs?: Crumb[]
  filter?: React.ReactNode
  actions?: React.ReactNode
  primary?: PrimaryAction
  tabs?: React.ReactNode
  tools?: React.ReactNode
  chips?: ActiveFilter[]
  onClearChips?: () => void
  scrollRef?: React.Ref<HTMLDivElement>
  testId?: string
  className?: string
  children: React.ReactNode
}) {
  const { t } = useLingui()
  const { chosen, set } = useProductScope()
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid={testId}>
      <PageHeader
        crumbs={crumbs ?? [{ label: t`Status` }]}
        filter={filter}
        actions={actions}
        primary={primary}
        testId={view === "incidents" ? "incidents-head" : view === "monitors" ? "monitors-head" : "status-head"}
      />
      {tabs ?? (
        <StatusViews current={view}>
          <ProductScopeCrumb value={chosen} onChange={(id) => set("inbox", id)} support look="chip" />
          {tools}
        </StatusViews>
      )}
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

export function StatusDetail({
  back,
  title,
  actions,
  aside,
  testId,
  children,
}: {
  back: { label: string; to: To }
  title: string
  actions?: React.ReactNode
  aside?: React.ReactNode
  testId?: string
  children: React.ReactNode
}) {
  const { t } = useLingui()
  return (
    <DetailLayout
      header={
        <PageHeader
          crumbs={[{ label: back.label, to: back.to, testId: "top-back" }, { label: title }]}
          actions={actions}
          testId="detail-header"
        />
      }
      panel={
        aside && (
          <PropertiesPanel label={t`Details`} look="ruled" docked={false}>
            {aside}
          </PropertiesPanel>
        )
      }
      testId={testId}
    >
      {children}
    </DetailLayout>
  )
}
