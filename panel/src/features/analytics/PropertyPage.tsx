import { Trans, useLingui } from "@lingui/react/macro"
import { Suspense, useState } from "react"
import { Navigate, Outlet, useRoute, useRouter } from "@hamur/adapter-react"

import { BackButton } from "@/components/BackButton"
import { ErrorAlert } from "@/components/ErrorAlert"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { Page } from "@/components/Page"
import { PageTabs } from "@/components/PageTabs"
import { PanelDialog } from "@/components/PanelDialog"
import { PickSelect } from "@/components/PickSelect"
import { Skeleton } from "@/components/ui/skeleton"
import { FirstEvent } from "@/features/analytics/FirstEvent"
import { OverviewInsights } from "@/features/analytics/Insights"
import { PeriodPicker } from "@/features/analytics/PeriodPicker"
import { useProperty } from "@/features/analytics/queries"
import { useView, useViewSearch } from "@/features/analytics/state"
import { UsageNotice } from "@/features/analytics/UsageNotice"
import { useAnalyticsText } from "@/features/analytics/text"
import { useScopedProperties, useViewNames, viewLink, VIEWS, type ViewKey } from "@/features/analytics/views"
import { ReportPage } from "@/features/reports/ReportPage"
import type { AnalyticsProperty } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"

const Filters = lazy(() => import("@/features/analytics/Filters").then((m) => ({ default: m.Filters })))
const ViewMenu = lazy(() => import("@/features/analytics/ViewMenu").then((m) => ({ default: m.ViewMenu })))

const TABS: ViewKey[] = ["overview", "goals", "funnels", "events"]
const NO_PERIOD: ViewKey[] = ["realtime", "retention", "settings"]
const NO_FILTERS: ViewKey[] = [...NO_PERIOD, "funnels"]
const COMPARED: ViewKey[] = ["overview", "sources", "locations", "devices", "support"]

function Meta({ p, view }: { p: AnalyticsProperty; view: ViewKey }) {
  const { i18n } = useLingui()
  const text = useAnalyticsText()
  const { range } = useView().view
  const day = (d: string) => new Date(`${d}T12:00:00Z`)
  const when = range.period
    ? text.period[range.period]
    : range.from && range.to
      ? new Intl.DateTimeFormat(i18n.locale, { day: "numeric", month: "short", year: "numeric" }).formatRange(
          day(range.from),
          day(range.to)
        )
      : ""
  const domain = p.domains[0]
  return (
    <>
      <span>
        <Trans>Cookieless count</Trans>
      </span>
      <span className="font-medium text-foreground">{p.name}</span>
      {domain && <span dir="ltr">{domain}</span>}
      {view === "realtime" ? (
        <span>
          <Trans>last 30 minutes, refreshed every 15 seconds</Trans>
        </span>
      ) : (
        !NO_PERIOD.includes(view) && when && <span>{when}</span>
      )}
    </>
  )
}

function More({ id, onInsights }: { id: string; onInsights?: () => void }) {
  const { t } = useLingui()
  const text = useAnalyticsText()
  const search = useViewSearch(true)
  const { canManage } = useSession()
  const { navigate } = useRouter()
  const go = (key: string, label: string, to: string) => ({ id: key, label, run: () => void navigate(to) })
  const settings = `/analytics/${id}/settings`
  return (
    <ActionMenu
      keys
      groups={[
        [
          go("property-live", t`Live`, `/analytics/${id}/realtime${search}`),
          go("property-pages", text.title.pages, `/analytics/${id}/pages${search}`),
          go("property-retention", t`Retention`, `/analytics/${id}/retention${search}`),
          go("property-questions", t`Questions`, `/analytics/${id}/support${search}`),
        ],
        onInsights ? [{ id: "property-insights", label: t`What changed`, run: onInsights }] : [],
        [
          go("property-settings", t`Settings`, settings),
          go("property-share", t`Share`, `${settings}?tab=sharing`),
          go("property-export", t`Export`, `${settings}?tab=data`),
        ],
        canManage ? [go("property-add", t`Add a website or app`, "/analytics/new")] : [],
      ]}
    />
  )
}

export function PropertyPage() {
  const { t } = useLingui()
  const { propertyId } = useRoute("analytics-propertyId").params
  const { path: pathname } = useRoute()
  const { navigate } = useRouter()
  const search = useViewSearch(true)
  const { list, items, inScope, ready } = useScopedProperties()
  const property = useProperty(propertyId)
  const p = property.data
  const { view } = useView()
  const filtered = view.filters.length > 0
  const [insights, setInsights] = useState(false)
  const current = VIEWS.find((v) => v === pathname.split("/")[3]) ?? "overview"
  const settings = current === "settings"
  const names = useViewNames()
  const tabs = TABS.map((v) => ({ key: v, to: viewLink(propertyId, v, search), label: names[v] }))
  if (p && ready && !inScope(p))
    return (
      <Navigate
        to={settings || current === "overview" ? `/analytics${search}` : `/analytics/${current}${search}`}
        replace
      />
    )
  const body = p ? (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <Outlet context={{ property: p }} />
    </Suspense>
  ) : property.error ? (
    <ErrorAlert error={property.error} />
  ) : (
    <Skeleton className="h-64 w-full" />
  )
  if (settings)
    return (
      <Page
        key={propertyId}
        title={p?.name ?? t`Settings`}
        back={
          <BackButton onClick={() => void navigate(viewLink(propertyId, "overview"))}>
            <Trans>Visitors</Trans>
          </BackButton>
        }
      >
        {body}
      </Page>
    )
  return (
    <ReportPage
      key={propertyId}
      title={t`Visitors`}
      tabs={<PageTabs label={t`Report pages`} tabs={tabs} current={current} />}
      meta={p && <Meta p={p} view={current} />}
      actions={
        <>
          {items.length > 1 && (
            <div className="w-44">
              <PickSelect
                label={t`Website or app`}
                value={propertyId}
                options={items.map((o) => [o.id, o.name])}
                onChange={(id) => void navigate(viewLink(id, current, search))}
              />
            </div>
          )}
          {!NO_PERIOD.includes(current) && <PeriodPicker />}
          <Suspense fallback={null}>
            <ViewMenu
              propertyId={propertyId}
              compare={COMPARED.includes(current)}
              segments={!NO_FILTERS.includes(current)}
            />
          </Suspense>
          <More id={propertyId} onInsights={current === "overview" && p ? () => setInsights(true) : undefined} />
        </>
      }
    >
      {filtered && !NO_FILTERS.includes(current) && (
        <Suspense fallback={null}>
          <Filters />
        </Suspense>
      )}
      <UsageNotice usage={list.data?.usage} />
      {p && !p.first_event_at && <FirstEvent propertyId={p.id} />}
      {body}
      {insights && p && (
        <PanelDialog
          title={<Trans>What changed</Trans>}
          onClose={() => setInsights(false)}
          className="sm:max-w-[640px]"
        >
          <OverviewInsights property={p} view={view} />
        </PanelDialog>
      )}
    </ReportPage>
  )
}
