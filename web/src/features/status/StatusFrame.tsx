import { useLingui } from "@lingui/react/macro"
import type { To } from "react-router"

import { DetailLayout } from "@/components/common/DetailLayout"
import { PropertiesPanel } from "@/components/common/PropertiesPanel"
import { PageHeader } from "@/components/shell/PageHeader"
import type { Views } from "@/components/shell/PlaceFrame"
import { usePagesMonitors } from "@/features/status/queries"
import { useScopeIncidents, useStatusScope } from "@/features/status/scope"
import { isClosed } from "@/features/status/text"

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

export function useStatusParts(current: StatusView): Views {
  const { t } = useLingui()
  const counts = useStatusCounts()
  return {
    label: t`Status`,
    current,
    items: [
      { key: "pages", label: t`Pages`, to: "/status", count: counts.pages, testId: "status-nav-overview" },
      {
        key: "incidents",
        label: t`Incidents`,
        to: "/incidents",
        count: counts.active,
        testId: "status-nav-incidents",
      },
      {
        key: "monitors",
        label: t`Monitors`,
        to: "/monitors",
        count: counts.down || counts.monitors,
        testId: "status-nav-monitors",
      },
    ],
  }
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
