import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, ChevronDownIcon, PlusIcon } from "lucide-react"
import { useNavigate, useParams, useSearchParams } from "react-router"

import { Dot } from "@/components/common"
import type { Views } from "@/components/shell/PlaceFrame"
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
import { productOf, useProductInbox, useProducts } from "@/lib/products"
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
  const inboxId = useProductInbox()
  const products = useProducts()
  const list = useAnalyticsProperties()
  const inScope = (p: AnalyticsProperty) => !inboxId || productOf(products, p.inbox_id ?? null)?.id === inboxId
  const items = (list.data?.items ?? []).filter(inScope)
  return { list, items, inScope, ready: !!products && !list.isPending }
}

function target(current: ViewKey) {
  return current === "settings" ? "overview" : current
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
        render={<Button variant="line" size="bar" className="max-w-44 min-w-0 gap-1.5 aria-expanded:bg-muted" />}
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

export function useAnalyticsParts(propertyId: string, current: ViewKey): Views {
  const { t } = useLingui()
  const names = useViewNames()
  const search = useViewSearch(true)
  return {
    label: t`Views`,
    current,
    items: VIEWS.map((v) => ({
      key: v,
      label: names[v],
      to: viewLink(propertyId, v, v === "settings" ? "" : search),
      testId: `analytics-nav-${v}`,
    })),
  }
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
