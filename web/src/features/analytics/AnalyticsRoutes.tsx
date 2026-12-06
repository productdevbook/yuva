import "@/features/analytics/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { ChartLineIcon, Share2Icon } from "lucide-react"
import { useRef, useState } from "react"
import {
  Link,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router"

import { Dot, ErrorLine, Segmented } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { FormGrid, FormPage } from "@/components/common/FormPage"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { ANALYTICS_KEYS } from "@/components/common/shortcuts"
import type { PrimaryAction } from "@/components/shell/PageHeader"
import { PlaceBody, PlaceFrame } from "@/components/shell/PlaceFrame"
import { ShortcutTip } from "@/components/shell/ShortcutTip"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { UsageBanner } from "@/features/analytics/AnalyticsColumn"
import {
  PropertyPicker,
  useAnalyticsParts,
  useDetailBack,
  useScopedProperties,
  viewLink,
  VIEWS,
  type ViewKey,
} from "@/features/analytics/AnalyticsFrame"
import { BreakdownView } from "@/features/analytics/Breakdown"
import { ComparePicker, RangePicker, SegmentPicker, useFilterChips } from "@/features/analytics/Controls"
import { EventsView } from "@/features/analytics/Events"
import { FunnelsView } from "@/features/analytics/Funnels"
import { GoalsView } from "@/features/analytics/Goals"
import { hostOnly, splitLines, useZones, WaitForFirstEvent } from "@/features/analytics/NewProperty"
import { Overview } from "@/features/analytics/Overview"
import { PagesView } from "@/features/analytics/Pages"
import { useAnalyticsProperties } from "@/features/analytics/properties"
import { useCreateProperty, useProperty } from "@/features/analytics/queries"
import { Realtime } from "@/features/analytics/Realtime"
import { RetentionView } from "@/features/analytics/Retention"
import { SettingsView } from "@/features/analytics/Settings"
import { SupportView } from "@/features/analytics/Support"
import { useView, useViewSearch } from "@/features/analytics/state"
import { formatCompact } from "@/features/analytics/text"
import { useProductInbox } from "@/lib/products"
import { useListCursor } from "@/features/inbox/listCursor"
import { Ago } from "@/components/common/Ago"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useNow } from "@/hooks/use-now"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

const NO_INBOX = "none"

type Kind = "web" | "ios" | "android"

const SNIPPET: Record<Kind, string> = { web: "html", ios: "swift", android: "kotlin" }

function AddPropertyForm({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const global = useProductInbox()
  const inboxes = useInboxes().data ?? []
  const zones = useZones()
  const create = useCreateProperty()
  const [kind, setKind] = useState<Kind>("web")
  const [name, setName] = useState("")
  const [domains, setDomains] = useState("")
  const [inbox, setInbox] = useState(global || NO_INBOX)
  const hosts = splitLines(domains).map(hostOnly).filter(Boolean)
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const products = {
    [NO_INBOX]: t`None, owners and admins only`,
    ...Object.fromEntries(inboxes.map((i) => [i.id, i.name])),
  }
  return (
    <FormPage
      inline
      title={<Trans>Add a website or app</Trans>}
      description={
        <Trans>
          Count visitors, pages, sources, places and devices without cookies and without storing IP addresses.
        </Trans>
      }
      submit={<Trans>Add and install</Trans>}
      ready={!!name.trim() && hosts.length > 0}
      busy={create.isPending}
      error={create.error}
      onCancel={onClose}
      onSubmit={() =>
        create.mutate(
          {
            name: name.trim(),
            domains: hosts,
            platforms: [kind],
            inbox_id: inbox === NO_INBOX ? undefined : inbox,
            timezone: zones.includes(zone) ? zone : "UTC",
          },
          {
            onSuccess: (p) =>
              navigate(
                `/analytics/${p.id}/settings?tab=install&snippet=${SNIPPET[kind]}&product=${inbox === NO_INBOX ? "" : inbox}`
              ),
          }
        )
      }
      testId="analytics-new"
    >
      <Field>
        <FieldLabel>
          <Trans>Platform</Trans>
        </FieldLabel>
        <div className="-mx-1 max-w-bleed overflow-x-auto px-1 py-1">
          <Segmented
            value={kind}
            onChange={setKind}
            label={t`Platform`}
            className="w-fit"
            items={[
              { value: "web", label: t`Website`, testId: "analytics-kind-web" },
              { value: "ios", label: t`iOS app`, testId: "analytics-kind-ios" },
              { value: "android", label: t`Android app`, testId: "analytics-kind-android" },
            ]}
          />
        </div>
      </Field>
      <FormGrid>
        <Field>
          <FieldLabel htmlFor="analytics-name">
            <Trans>Name</Trans>
          </FieldLabel>
          <Input
            id="analytics-name"
            autoFocus
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
            placeholder={kind === "web" ? t`For example Fieldnote website` : t`For example Fieldnote for iPhone`}
            data-testid="analytics-name"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="analytics-domains">
            {kind === "web" ? <Trans>Domains</Trans> : <Trans>Website</Trans>}
          </FieldLabel>
          <Input
            id="analytics-domains"
            dir="ltr"
            value={domains}
            onChange={(e) => setDomains(e.target.value)}
            placeholder="www.example.com"
            data-testid="analytics-domains"
          />
          <FieldDescription>
            {kind === "web" ? (
              <Trans>Separate several with spaces. *.example.com covers every subdomain.</Trans>
            ) : (
              <Trans>The app’s own website. Events from the app are not checked against it.</Trans>
            )}
          </FieldDescription>
        </Field>
        {inboxes.length > 0 && (
          <Field>
            <FieldLabel>
              <Trans>Product</Trans>
            </FieldLabel>
            <Select value={inbox} items={products} onValueChange={(v) => v && setInbox(String(v))}>
              <SelectTrigger className="h-9 w-full min-w-0" aria-label={t`Product`} data-testid="analytics-inbox">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_INBOX}>{products[NO_INBOX]}</SelectItem>
                {inboxes.map((i) => (
                  <SelectItem key={i.id} value={i.id}>
                    <Dot color={i.branding.color} className="mt-1.5 size-2 rounded-mark" />
                    {i.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldDescription>
              <Trans>Agents of this product can see the numbers.</Trans>
            </FieldDescription>
          </Field>
        )}
      </FormGrid>
    </FormPage>
  )
}

function AnalyticsHome({ adding = false }: { adding?: boolean }) {
  const { list, items } = useScopedProperties()
  const first = items[0]
  if (!adding && first && items.length === 1 && !list.isPending)
    return <Navigate to={`/analytics/${first.id}`} replace />
  return <PropertyList adding={adding} />
}

function PropertyList({ adding }: { adding: boolean }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const navigate = useNavigate()
  const { list, items } = useScopedProperties()
  const inboxes = useInboxes().data ?? []
  const colors = new Map(inboxes.map((i) => [i.id, i.branding.color]))
  const now = useNow(60_000)
  const listRef = useRef<HTMLDivElement>(null)
  const open = (id: string) => navigate(`/analytics/${id}`)
  const { cursorId } = useListCursor(items, null, open, !adding, listRef, true, true)
  const add = () => navigate("/analytics/new")
  const blank = !!list.data && items.length === 0
  const create =
    canManage && !adding
      ? { label: t`Add a website`, onClick: add, shortcut: ANALYTICS_KEYS.add, testId: "analytics-home-add" }
      : undefined
  return (
    <PlaceFrame
      testId="analytics-home"
      headTestId="analytics-head"
      title={t`Visitors`}
      scrollRef={listRef}
      primary={blank ? undefined : create}
    >
      <PlaceBody>
        {adding && canManage && <AddPropertyForm onClose={() => navigate("/analytics", { replace: true })} />}
        {list.data && <UsageBanner usage={list.data.usage} />}
      </PlaceBody>
      <div className="flex flex-1 flex-col">
        {list.error ? (
          <ErrorLine error={list.error} />
        ) : blank ? (
          <EmptyView
            look="hero"
            testId="analytics-empty"
            icon={<ChartLineIcon aria-hidden className="size-6.5 text-faint" />}
            title={<Trans>Count your website’s visitors</Trans>}
            primary={create}
          />
        ) : (
          <ul
            className="m-0 flex list-none flex-col p-0"
            aria-label={t`Sites and apps`}
            aria-busy={list.isPending}
            data-testid="analytics-properties"
          >
            {list.isPending ? (
              <ListSkeleton rows={4} />
            ) : (
              items.map((p) => {
                const color = inboxes.length > 1 && p.inbox_id ? colors.get(p.inbox_id) : undefined
                const quiet = !p.last_event_at || now - Date.parse(p.last_event_at) > 86_400_000
                return (
                  <ListRow
                    key={p.id}
                    to={`/analytics/${p.id}`}
                    rowId={p.id}
                    cursor={cursorId === p.id}
                    testId="analytics-property"
                    icon={color ? <Dot color={color} className="size-1.75 shrink-0 rounded-mark" /> : undefined}
                    title={p.name}
                    secondary={<span dir="ltr">{p.domains.join(", ")}</span>}
                    labels={
                      <span className="inline-flex items-center gap-1.5 text-caption text-muted-foreground">
                        <span
                          aria-hidden
                          className={cn("size-1.5 shrink-0 rounded-full", quiet ? "bg-warn" : "bg-ok")}
                        />
                        {p.last_event_at ? (
                          <Ago iso={p.last_event_at} />
                        ) : (
                          <span data-testid="analytics-quiet">
                            <Trans>No events yet</Trans>
                          </span>
                        )}
                      </span>
                    }
                    meta={
                      <span className="tabular-nums" title={t`Visitors today`}>
                        {formatCompact(p.visitors_today, i18n.locale)}
                      </span>
                    }
                  />
                )
              })
            )}
          </ul>
        )}
      </div>
    </PlaceFrame>
  )
}

const HEADED: ViewKey[] = ["overview", "pages", "goals"]

const pickerClass = "h-7 max-w-40 shrink-0 rounded-md bg-background text-small"

function PropertyLayout() {
  const { t } = useLingui()
  const { propertyId = "" } = useParams()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { canManage } = useSession()
  const search = useViewSearch(true)
  const [params] = useSearchParams()
  const { inScope, ready } = useScopedProperties()
  const { clearFilters } = useView()
  const chips = useFilterChips()
  const property = useProperty(propertyId)
  const list = useAnalyticsProperties().data
  const usage = list?.usage
  const last = pathname.split("/")[3] as ViewKey | undefined
  const current: ViewKey = last && VIEWS.includes(last) ? last : "overview"
  const p = property.data
  const parts = useAnalyticsParts(propertyId, current)
  const back = useDetailBack(current)
  useHotkeys({ Escape: () => back && navigate(back.to) }, !!back)
  if (!p) {
    return (
      <PlaceFrame
        testId="analytics-property"
        title={t`Visitors`}
        parts={parts}
        tools={<PropertyPicker current={current} />}
      >
        <PlaceBody>
          {property.error ? <ErrorLine error={property.error} /> : <Skeleton className="h-64 rounded-lg" />}
        </PlaceBody>
      </PlaceFrame>
    )
  }
  if (ready && !inScope(p))
    return (
      <Navigate
        to={current === "settings" || current === "overview" ? "/analytics" : `/analytics/${current}${search}`}
        replace
      />
    )
  const controls = current !== "realtime" && current !== "settings" && current !== "retention"
  const headed = HEADED.includes(current)
  const filtered = controls && (headed ? current !== "pages" : current !== "funnels")
  const picked = params.get("goal")
  const newGoal = new URLSearchParams(search)
  newGoal.set("goal", "new")
  const primary: PrimaryAction | undefined =
    !canManage || back
      ? undefined
      : current === "goals"
        ? picked === "new"
          ? undefined
          : { label: t`New goal`, to: `?${newGoal.toString()}`, testId: "analytics-goal-new" }
        : {
            label: t`Add a website`,
            onClick: () => navigate("/analytics/new"),
            shortcut: ANALYTICS_KEYS.add,
            testId: "analytics-add-primary",
          }
  const share = canManage && current !== "goals" && current !== "pages" && current !== "settings" && (
    <ShortcutTip label={t`Share`}>
      <Button
        variant="plain"
        size="icon-bar"
        render={<Link to={`/analytics/${p.id}/settings?tab=sharing`} />}
        aria-label={t`Share`}
        data-testid="analytics-share"
      >
        <Share2Icon aria-hidden />
      </Button>
    </ShortcutTip>
  )
  return (
    <PlaceFrame
      key={p.id}
      testId="analytics-property"
      headTestId="analytics-head"
      title={t`Visitors`}
      crumbs={
        back
          ? [
              { label: p.name, to: viewLink(p.id, "overview", search) },
              { label: back.label, to: back.to, testId: "top-back" },
              { label: back.name },
            ]
          : undefined
      }
      primary={primary}
      parts={back ? undefined : parts}
      tools={
        <>
          {!back && <PropertyPicker property={p} current={current} />}
          {controls && (
            <>
              {current !== "goals" && <RangePicker plain className={pickerClass} />}
              {!headed && current !== "events" && current !== "funnels" && <ComparePicker className={pickerClass} />}
              {!headed && current !== "funnels" && <SegmentPicker propertyId={p.id} className={pickerClass} />}
            </>
          )}
        </>
      }
      actions={share || undefined}
      chips={filtered ? chips : []}
      onClearChips={clearFilters}
    >
      <PlaceBody>
        {usage && <UsageBanner usage={usage} />}
        {!p.first_event_at && current !== "settings" && <WaitForFirstEvent propertyId={p.id} />}
        <Outlet context={{ property: p }} />
      </PlaceBody>
    </PlaceFrame>
  )
}

function PropertyRoute() {
  const { propertyId = "" } = useParams()
  const view = VIEWS.find((v) => v === propertyId)
  return view ? <FirstPropertyView view={view} /> : <PropertyLayout />
}

function FirstPropertyView({ view }: { view: ViewKey }) {
  const { search } = useLocation()
  const { list, items } = useScopedProperties()
  if (list.isPending) return null
  const first = items[0]
  return <Navigate to={first ? viewLink(first.id, view, search) : "/analytics"} replace />
}

function ToInstall() {
  const { propertyId } = useParams()
  return <Navigate to={`/analytics/${propertyId}/settings?tab=install`} replace />
}

export default function AnalyticsRoutes() {
  return (
    <Routes>
      <Route index element={<AnalyticsHome />} />
      <Route path="new" element={<AnalyticsHome adding />} />
      <Route path="new/:propertyId" element={<ToInstall />} />
      <Route path=":propertyId" element={<PropertyRoute />}>
        <Route index element={<Overview />} />
        <Route path="realtime" element={<Realtime />} />
        <Route path="pages" element={<PagesView />} />
        <Route path="sources" element={<BreakdownView group="sources" />} />
        <Route path="locations" element={<BreakdownView group="locations" />} />
        <Route path="devices" element={<BreakdownView group="devices" />} />
        <Route path="events" element={<EventsView />} />
        <Route path="goals" element={<GoalsView />} />
        <Route path="funnels" element={<FunnelsView />} />
        <Route path="retention" element={<RetentionView />} />
        <Route path="support" element={<SupportView />} />
        <Route path="settings" element={<SettingsView />} />
        <Route path="*" element={<Navigate to=".." replace />} />
      </Route>
    </Routes>
  )
}
