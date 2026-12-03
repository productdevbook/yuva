import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, ChevronDownIcon, PlusIcon } from "lucide-react"
import { useNavigate, useParams, useSearchParams } from "react-router"

import { Dot } from "@/components/common"
import { FilterChips, type ActiveFilter } from "@/components/shell/FilterChips"
import { PageHeader, type Crumb, type PrimaryAction } from "@/components/shell/PageHeader"
import { ProductCrumb } from "@/components/shell/ProductCrumb"
import { ViewTabs } from "@/components/shell/ViewTabs"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useAnalyticsProperties } from "@/features/analytics/properties"
import { useFunnels, useGoals } from "@/features/analytics/queries"
import { useViewSearch } from "@/features/analytics/state"
import { useAnalyticsText } from "@/features/analytics/text"
import { useInboxFilter } from "@/features/inbox/inboxFilter"
import type { AnalyticsProperty } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

export const VIEWS = [
  "overview",
  "realtime",
  "pages",
  "sources",
  "locations",
  "devices",
  "events",
  "goals",
  "funnels",
  "retention",
  "support",
  "settings",
] as const
export type ViewKey = (typeof VIEWS)[number]

function useViewNames(): Record<ViewKey, string> {
  const { t } = useLingui()
  const text = useAnalyticsText()
  return {
    overview: t`Overview`,
    realtime: t`Realtime`,
    pages: text.title.pages,
    sources: t`Sources`,
    locations: t`Locations`,
    devices: t`Devices`,
    events: t`Events`,
    goals: t`Goals`,
    funnels: t`Funnels`,
    retention: t`Retention`,
    support: t`Support`,
    settings: t`Settings`,
  }
}

export function viewLink(id: string, v: ViewKey, search = "") {
  return `/analytics/${id}${v === "overview" ? "" : `/${v}`}${search}`
}

export function useScopedProperties() {
  const [inboxId] = useInboxFilter()
  const list = useAnalyticsProperties()
  const items = (list.data?.items ?? []).filter((p) => !inboxId || p.inbox_id === inboxId)
  return { list, items }
}

function target(current: ViewKey) {
  return current === "settings" ? "overview" : current
}

export function PropertyProductCrumb({ property, current }: { property: AnalyticsProperty; current: ViewKey }) {
  const navigate = useNavigate()
  const { items } = useScopedProperties()
  const inboxes = useInboxes().data ?? []
  const owners = new Set(items.map((p) => p.inbox_id).filter(Boolean))
  const products = inboxes
    .filter((i) => owners.has(i.id))
    .map((i) => ({ id: i.id, name: i.name, color: i.branding.color ?? "" }))
  if (!property.inbox_id || products.length < 2) return null
  return (
    <ProductCrumb
      products={products}
      value={property.inbox_id}
      look="chip"
      onChange={(id) => {
        const next = items.find((p) => p.inbox_id === id)
        if (next && next.id !== property.id) navigate(viewLink(next.id, target(current)))
      }}
    />
  )
}

export function PropertyPicker({ property, current }: { property?: AnalyticsProperty; current: ViewKey }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { canManage } = useSession()
  const search = useViewSearch(true)
  const { items } = useScopedProperties()
  const inboxes = useInboxes().data ?? []
  const colors = new Map(inboxes.map((i) => [i.id, i.branding.color]))
  const name = property?.name ?? t`All sites and apps`
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="xs"
            className="max-w-52 min-w-0 gap-1.5 border border-hairline text-fg2 aria-expanded:bg-muted"
          />
        }
        aria-label={t`Website or app`}
        data-testid="analytics-property-picker"
      >
        <span className="min-w-0 truncate" data-testid="analytics-property-name">
          {name}
        </span>
        <ChevronDownIcon aria-hidden className="size-3 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <Trans>Sites and apps</Trans>
          </DropdownMenuLabel>
          {items.length > 1 && (
            <DropdownMenuItem onClick={() => navigate("/analytics")} data-testid="analytics-nav-all">
              <Trans>All sites and apps</Trans>
            </DropdownMenuItem>
          )}
          {items.map((o) => (
            <DropdownMenuItem
              key={o.id}
              onClick={() => navigate(viewLink(o.id, target(current), o.id === property?.id ? search : ""))}
              aria-current={o.id === property?.id ? "page" : undefined}
              className="aria-[current=page]:font-medium"
              data-testid="analytics-nav-property"
            >
              {inboxes.length > 1 && o.inbox_id && (
                <Dot color={colors.get(o.inbox_id)} className="size-1.75 shrink-0 rounded-mark" />
              )}
              <span className="min-w-0 flex-1 truncate">{o.name}</span>
              {o.id === property?.id && <CheckIcon className="text-brand" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        {canManage && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate("/analytics/new")} data-testid="analytics-add">
              <PlusIcon />
              <Trans>Add a website or app</Trans>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AnalyticsViews({
  propertyId,
  current,
  children,
}: {
  propertyId: string
  current: ViewKey
  children?: React.ReactNode
}) {
  const { t } = useLingui()
  const names = useViewNames()
  const search = useViewSearch(true)
  return (
    <ViewTabs
      current={current}
      label={t`Views`}
      tabs={VIEWS.map((v) => ({
        key: v,
        label: names[v],
        to: viewLink(propertyId, v, v === "settings" ? "" : search),
        testId: `analytics-nav-${v}`,
      }))}
    >
      {children}
    </ViewTabs>
  )
}

export function AnalyticsShell({
  title,
  crumbs,
  actions,
  primary,
  tabs,
  controls,
  chips = [],
  onClearChips,
  testId,
  children,
}: {
  title?: React.ReactNode
  crumbs?: Crumb[]
  actions?: React.ReactNode
  primary?: PrimaryAction
  tabs?: React.ReactNode
  controls?: React.ReactNode
  chips?: ActiveFilter[]
  onClearChips?: () => void
  testId?: string
  children: React.ReactNode
}) {
  const { t } = useLingui()
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid={testId}>
      <PageHeader title={title} crumbs={crumbs} actions={actions} primary={primary} testId="analytics-head" />
      {tabs}
      <FilterChips filters={chips} onClear={onClearChips} lead={controls} clearTestId="analytics-clear-filters" />
      <div className="pb-page flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto">
        <main
          aria-label={t`Analytics`}
          className="@container mx-auto flex w-full max-w-300 min-w-0 flex-1 flex-col gap-4 px-6 pt-5 phone:px-4 phone:pt-4"
        >
          {children}
        </main>
      </div>
    </div>
  )
}

export function useDetailBack(current: ViewKey) {
  const names = useViewNames()
  const { propertyId = "" } = useParams()
  const [params] = useSearchParams()
  const key = current === "goals" ? "goal" : current === "funnels" ? "funnel" : ""
  const id = key ? params.get(key) : null
  const goals = useGoals(propertyId, key === "goal" && !!id).data
  const funnels = useFunnels(propertyId, key === "funnel" && !!id).data
  const event = current === "events" ? params.get("event") : null
  if (event) {
    const rest = new URLSearchParams(params)
    rest.delete("event")
    rest.delete("prop")
    const q = rest.toString()
    return { label: names.events, to: viewLink(propertyId, "events", q ? `?${q}` : ""), name: event }
  }
  if (!key || !id || id === "new") return undefined
  const next = new URLSearchParams(params)
  next.delete(key)
  const s = next.toString()
  const name = (current === "goals" ? goals : funnels)?.find((x) => x.id === id)?.name
  return { label: names[current], to: viewLink(propertyId, current, s ? `?${s}` : ""), name: name ?? names[current] }
}
