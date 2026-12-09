import "@/features/analytics/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { EllipsisIcon } from "lucide-react"
import { Suspense, useEffect, useMemo, useState } from "react"
import { Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from "react-router"

import { Choices } from "@/components/Choices"
import { EmptyPage } from "@/components/EmptyPage"
import { MenuButton } from "@/components/MenuButton"
import { PreferenceItems } from "@/components/PreferenceItems"
import { Button } from "@/components/ui/button"
import { DropdownMenuGroup } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { Overview } from "@/features/analytics/Overview"
import { PeriodPicker } from "@/features/analytics/PeriodPicker"
import { ShareContext, shareHeaders, type ShareScope } from "@/features/analytics/queries"
import { formatInZone, SHARE_VIEWS, useShareViewNames } from "@/features/analytics/shareText"
import { useViewSearch } from "@/features/analytics/state"
import { Unlock } from "@/features/analytics/Unlock"
import { api, ApiError, unwrap, type AnalyticsProperty, type AnalyticsShareView } from "@/lib/api"
import { lazy } from "@/lib/lazy"

const Breakdown = lazy(() => import("@/features/analytics/Breakdown").then((m) => ({ default: m.Breakdown })))
const Events = lazy(() => import("@/features/analytics/Events").then((m) => ({ default: m.Events })))
const Goals = lazy(() => import("@/features/analytics/Goals").then((m) => ({ default: m.Goals })))
const Realtime = lazy(() => import("@/features/analytics/Realtime").then((m) => ({ default: m.Realtime })))

function asProperty(token: string, p: ShareScope["property"]): AnalyticsProperty {
  return {
    id: token,
    name: p.name,
    public_key: "",
    domains: [],
    platforms: p.platforms,
    timezone: p.timezone,
    currency: p.currency,
    collection: "anonymous",
    consent_features: [],
    audience: "general",
    excluded_paths: [],
    excluded_ips: [],
    path_rules: [],
    tracked_props: [],
    visitors_today: 0,
    created_at: "",
    updated_at: "",
  }
}

function useForcedTheme() {
  const theme = new URLSearchParams(useLocation().search).get("theme")
  useEffect(() => {
    if (theme === "light" || theme === "dark") document.documentElement.classList.toggle("dark", theme === "dark")
  }, [theme])
}

function Frame({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) {
  const { t } = useLingui()
  return (
    <div className="mx-auto flex min-h-svh max-w-6xl flex-col gap-5 p-4 md:p-8">
      <main className="flex flex-1 flex-col gap-5">{children}</main>
      <footer className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
        <Trans>Shared with Yuva</Trans>
        {footer}
        <div className="ms-auto">
          <MenuButton
            align="end"
            button={
              <Button variant="ghost" size="icon" aria-label={t`Theme and language`}>
                <EllipsisIcon />
              </Button>
            }
          >
            <DropdownMenuGroup>
              <PreferenceItems />
            </DropdownMenuGroup>
          </MenuButton>
        </div>
      </footer>
    </div>
  )
}

function SharedLayout({ scope, expiresAt }: { scope: ShareScope; expiresAt?: string }) {
  const { t, i18n } = useLingui()
  const names = useShareViewNames()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const search = useViewSearch()
  const property = useMemo(() => asProperty(scope.token, scope.property), [scope.token, scope.property])
  const views = SHARE_VIEWS.filter((v) => scope.views.includes(v))
  const current = views.find((v) => v === pathname.split("/")[3]) ?? views[0]
  const expires = expiresAt ? formatInZone(expiresAt, i18n.locale, property.timezone) : ""
  useEffect(() => {
    const before = document.title
    document.title = property.name
    return () => {
      document.title = before
    }
  }, [property.name])
  return (
    <Frame footer={expires && <Trans>Available until {expires}</Trans>}>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 text-2xl font-medium tracking-tight break-words" dir="auto">
          {property.name}
        </h1>
        <span className="text-sm text-muted-foreground" title={t`Days are counted in this time zone`}>
          {property.timezone}
        </span>
        {current !== "realtime" && (
          <div className="sm:ms-auto">
            <PeriodPicker />
          </div>
        )}
      </header>
      {views.length > 1 && (
        <Choices
          label={t`Views`}
          value={current}
          options={views.map((v) => [v, names[v]] as const)}
          onChange={(v) => void navigate(`/share/${scope.token}${v === views[0] ? "" : `/${v}`}${search}`)}
        />
      )}
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Outlet context={{ property }} />
      </Suspense>
    </Frame>
  )
}

function viewElement(v: AnalyticsShareView) {
  if (v === "overview") return <Overview />
  if (v === "realtime") return <Realtime />
  if (v === "events") return <Events />
  if (v === "goals") return <Goals />
  return <Breakdown group={v} />
}

export function SharePage() {
  const { token = "" } = useParams()
  const [access, setAccess] = useState<string>()
  const [again, setAgain] = useState(false)
  useForcedTheme()
  const page = useQuery({
    queryKey: ["share", token, access ?? "", "page"],
    queryFn: () =>
      unwrap(
        api.GET("/client/v1/analytics-shares/{token}", {
          params: { path: { token } },
          headers: shareHeaders(access),
        })
      ),
    staleTime: 5 * 60_000,
    retry: false,
  })
  const data = page.data
  const scope = useMemo<ShareScope | null>(
    () =>
      data?.property && (!data.password_required || access)
        ? {
            token,
            access,
            views: data.views ?? [],
            property: data.property,
            goals: data.goals ?? [],
            geo: data.geoip,
            locked: () => {
              setAgain(true)
              setAccess(undefined)
            },
          }
        : null,
    [data, token, access]
  )
  if (page.isPending)
    return (
      <Frame>
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-64 w-full" />
      </Frame>
    )
  const views = SHARE_VIEWS.filter((v) => scope?.views.includes(v))
  const status = page.error instanceof ApiError ? page.error.status : 0
  if (status === 404 || (scope && views.length === 0))
    return (
      <Frame>
        <EmptyPage
          title={<Trans>This link is not available</Trans>}
          text={<Trans>It may have expired or been revoked. Ask the person who shared it for a new one.</Trans>}
        />
      </Frame>
    )
  if (page.error)
    return (
      <Frame>
        <EmptyPage
          title={<Trans>The report could not be loaded</Trans>}
          text={
            status === 429 ? (
              <Trans>Too many requests from your network. Wait a minute and reload the page.</Trans>
            ) : undefined
          }
          action={
            <Button variant="outline" onClick={() => void page.refetch()}>
              <Trans>Try again</Trans>
            </Button>
          }
        />
      </Frame>
    )
  if (!scope)
    return (
      <Frame>
        <Unlock
          token={token}
          again={again}
          onUnlocked={(a) => {
            setAgain(false)
            setAccess(a)
          }}
        />
      </Frame>
    )
  return (
    <ShareContext value={scope}>
      <Routes>
        <Route element={<SharedLayout scope={scope} expiresAt={data?.expires_at} />}>
          {views.map((v, i) => (
            <Route key={v} {...(i === 0 ? { index: true } : { path: v })} element={viewElement(v)} />
          ))}
          <Route path="*" element={<Navigate to={`/share/${token}`} replace />} />
        </Route>
      </Routes>
    </ShareContext>
  )
}
