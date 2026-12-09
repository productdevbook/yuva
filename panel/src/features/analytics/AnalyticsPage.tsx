import "@/features/analytics/i18n"

import { Navigate, Route, Routes, useLocation, useParams } from "react-router"

import { Overview } from "@/features/analytics/Overview"
import { PropertiesPage } from "@/features/analytics/PropertiesPage"
import { PropertyPage } from "@/features/analytics/PropertyPage"
import { useScopedProperties, viewLink, VIEWS, type ViewKey } from "@/features/analytics/views"
import { lazy } from "@/lib/lazy"

const Breakdown = lazy(() => import("@/features/analytics/Breakdown").then((m) => ({ default: m.Breakdown })))
const Events = lazy(() => import("@/features/analytics/Events").then((m) => ({ default: m.Events })))
const Funnels = lazy(() => import("@/features/analytics/Funnels").then((m) => ({ default: m.Funnels })))
const Goals = lazy(() => import("@/features/analytics/Goals").then((m) => ({ default: m.Goals })))
const Questions = lazy(() => import("@/features/analytics/Questions").then((m) => ({ default: m.Questions })))
const Realtime = lazy(() => import("@/features/analytics/Realtime").then((m) => ({ default: m.Realtime })))
const Retention = lazy(() => import("@/features/analytics/Retention").then((m) => ({ default: m.Retention })))
const Settings = lazy(() => import("@/features/analytics/settings/Settings").then((m) => ({ default: m.Settings })))

function FirstPropertyView({ view }: { view: ViewKey }) {
  const { search } = useLocation()
  const { items, ready, list } = useScopedProperties()
  if (!ready && !list.error) return null
  return <Navigate to={items[0] ? viewLink(items[0].id, view, search) : `/analytics${search}`} replace />
}

function PropertyRoute() {
  const { propertyId } = useParams()
  const view = VIEWS.find((v) => v === propertyId)
  return view ? <FirstPropertyView view={view} /> : <PropertyPage />
}

function ToInstall() {
  return <Navigate to={`/analytics/${useParams().propertyId}/settings?tab=install`} replace />
}

export function AnalyticsPage() {
  return (
    <Routes>
      <Route index element={<PropertiesPage />} />
      <Route path="new" element={<PropertiesPage adding />} />
      <Route path="new/:propertyId" element={<ToInstall />} />
      <Route path=":propertyId" element={<PropertyRoute />}>
        <Route index element={<Overview />} />
        <Route path="realtime" element={<Realtime />} />
        <Route path="pages" element={<Breakdown group="pages" all />} />
        <Route path="sources" element={<Breakdown group="sources" all />} />
        <Route path="locations" element={<Breakdown group="locations" all />} />
        <Route path="devices" element={<Breakdown group="devices" all />} />
        <Route path="events" element={<Events />} />
        <Route path="goals" element={<Goals />} />
        <Route path="funnels" element={<Funnels />} />
        <Route path="retention" element={<Retention />} />
        <Route path="support" element={<Questions />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to=".." replace />} />
      </Route>
    </Routes>
  )
}
