import type { components } from "@/lib/schema.gen"
import type { Inbox } from "@/lib/api"
import { productOf, type Product } from "@/lib/products"

type S = components["schemas"]

export type Home = S["Home"]

export type ProductRow = {
  inbox: Inbox
  home: S["HomeProduct"]
  visitors?: Visitors
  status?: S["StatusComponentStateValue"]
}

type Visitors = { today: number; days: number[] }

export function rate({ good, bad }: { good: number; bad: number }) {
  return good + bad > 0 ? good / (good + bad) : undefined
}

export function change(now: number | undefined, before: number | undefined) {
  return now !== undefined && before ? now / before - 1 : undefined
}

export function present(values: (number | undefined)[]) {
  return values.filter((v) => v !== undefined)
}

export function visitorsOf(properties: S["HomeProperty"][]): Visitors | undefined {
  if (!properties.some((p) => p.visitors_today > 0 || p.days.some((d) => d.visitors > 0))) return undefined
  const whole = properties[0].days.slice(0, -1)
  return {
    today: properties.reduce((n, p) => n + p.visitors_today, 0),
    days: whole.map((_, i) => properties.reduce((n, p) => n + (p.days[i]?.visitors ?? 0), 0)),
  }
}

export function productRows(home: Home, products: Product[]): ProductRow[] {
  return home.products
    .flatMap((p) => {
      const inbox = productOf(products, p.inbox_id)?.inbox
      if (!inbox) return []
      const own = home.analytics?.properties.filter((x) => x.inbox_id === p.inbox_id) ?? []
      const page = home.status_pages.find((s) => s.inbox_id === p.inbox_id && s.published && s.components.length > 0)
      return [{ inbox, home: p, visitors: visitorsOf(own), status: page?.state }]
    })
    .toSorted((a, b) => since(a) - since(b) || b.home.conversations - a.home.conversations)
}

function since({ home }: ProductRow) {
  return home.waiting_since ? Date.parse(home.waiting_since) : Number.MAX_SAFE_INTEGER
}

export type Health = {
  tone: "late" | "warn" | "good"
  reason: "status" | "sla" | "waiting" | "rating" | "fine"
  days: number
}

const DAY = 86_400_000
const RANK = { late: 0, warn: 1, good: 2 }

export function healthOf(row: ProductRow, now: number): Health {
  const days = row.home.waiting_since ? Math.floor((now - Date.parse(row.home.waiting_since)) / DAY) : 0
  const happy = rate(row.home)
  if (row.status && row.status !== "operational" && row.status !== "maintenance")
    return { tone: "late", reason: "status", days }
  if (row.home.open_sla_breached > 0) return { tone: "late", reason: "sla", days }
  if (days >= 2) return { tone: "late", reason: "waiting", days }
  if (happy !== undefined && happy < 0.8) return { tone: "warn", reason: "rating", days }
  if (days >= 1) return { tone: "warn", reason: "waiting", days }
  return { tone: "good", reason: "fine", days }
}

export function byAttention(rows: ProductRow[], now: number) {
  return rows.toSorted((a, b) => RANK[healthOf(a, now).tone] - RANK[healthOf(b, now).tone])
}

export function isQuiet({ inbox, activity }: Home) {
  return inbox.open + activity.conversations + activity.closed + activity.previous.conversations === 0
}
