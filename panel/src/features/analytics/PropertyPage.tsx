import { Trans, useLingui } from "@lingui/react/macro"
import { lazy, Suspense } from "react"
import { Navigate, Outlet, useLocation, useNavigate, useParams } from "react-router"

import { PlaceTabs } from "@/app/PlaceTabs"
import { BackButton } from "@/components/BackButton"
import { ErrorAlert } from "@/components/ErrorAlert"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { Page } from "@/components/Page"
import { PickSelect } from "@/components/PickSelect"
import { ScopeChip } from "@/components/ScopeChip"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { FirstEvent } from "@/features/analytics/FirstEvent"
import { PeriodPicker } from "@/features/analytics/PeriodPicker"
import { useProperty } from "@/features/analytics/queries"
import { useView, useViewSearch } from "@/features/analytics/state"
import { UsageNotice } from "@/features/analytics/UsageNotice"
import { useScopedProperties, useViewNames, viewLink, VIEWS, type ViewKey } from "@/features/analytics/views"
import { useSession } from "@/lib/session"

const Filters = lazy(() => import("@/features/analytics/Filters").then((m) => ({ default: m.Filters })))
const ViewMenu = lazy(() => import("@/features/analytics/ViewMenu").then((m) => ({ default: m.ViewMenu })))

const TABS: ViewKey[] = ["overview", "realtime", "pages", "events", "goals", "funnels", "retention", "support"]
const BREAKDOWNS: ViewKey[] = ["pages", "sources", "locations", "devices"]
const NO_PERIOD: ViewKey[] = ["realtime", "retention", "settings"]
const NO_FILTERS: ViewKey[] = [...NO_PERIOD, "funnels"]
const COMPARED: ViewKey[] = ["overview", "sources", "locations", "devices", "support"]

function ViewTabs({ current, go }: { current: ViewKey; go: (v: ViewKey) => void }) {
  const { t } = useLingui()
  const names = useViewNames()
  return (
    <div className="-mx-1 min-w-0 overflow-x-auto px-1">
      <Tabs value={BREAKDOWNS.includes(current) ? "pages" : current} onValueChange={(v) => v && go(v as ViewKey)}>
        <TabsList variant="line" aria-label={t`Views`}>
          {TABS.map((v) => (
            <TabsTrigger key={v} value={v}>
              {v === "pages" ? t`Visits` : names[v]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    </div>
  )
}

function More({ id }: { id: string }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const navigate = useNavigate()
  const go = (key: string, label: string, to: string) => ({ id: key, label, run: () => void navigate(to) })
  const settings = `/analytics/${id}/settings`
  return (
    <ActionMenu
      keys
      groups={[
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
  const { propertyId = "" } = useParams()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const search = useViewSearch(true)
  const { list, items, inScope, ready } = useScopedProperties()
  const property = useProperty(propertyId)
  const p = property.data
  const filtered = useView().view.filters.length > 0
  const current = VIEWS.find((v) => v === pathname.split("/")[3]) ?? "overview"
  const settings = current === "settings"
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
    <Page key={propertyId} title={t`Reports`} actions={<More id={propertyId} />} tabs={<PlaceTabs />}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <ViewTabs current={current} go={(v) => void navigate(viewLink(propertyId, v, search))} />
        <div className="ms-auto flex flex-wrap items-center gap-2">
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
          <ScopeChip />
        </div>
      </div>
      {filtered && !NO_FILTERS.includes(current) && (
        <Suspense fallback={null}>
          <Filters />
        </Suspense>
      )}
      <UsageNotice usage={list.data?.usage} />
      {p && !p.first_event_at && <FirstEvent propertyId={p.id} />}
      {body}
    </Page>
  )
}
