import type { DirectoryQuery } from "@/features/contact/queries"
import type { SavedView, SavedViewFilters } from "@/lib/api"

const ATTRIBUTE = /^attribute\.[A-Za-z0-9_.-]{1,64}$/

function isAttribute(key: string): key is `attribute.${string}` {
  return ATTRIBUTE.test(key)
}

export function queryOf(params: URLSearchParams): DirectoryQuery {
  const out: DirectoryQuery = {}
  const tab = params.get("tab")
  if (tab === "customers") out.kind = "known"
  if (tab === "visitors") out.kind = "visitor"
  if (params.get("open") === "1") out.has_open = true
  if (params.get("blocked") === "1") out.blocked = true
  if (params.get("undeliverable") === "1") out.undeliverable = true
  if (tab === "recent" || params.get("sort") === "last_seen") out.sort = "last_seen"
  const q = params.get("q")?.trim()
  if (q) out.q = q
  const product = params.get("product")
  if (product) out.product_inbox_id = product
  const tags = params.get("tag_id")?.split(",").filter(Boolean)
  if (tags?.length) out.tag_id = tags
  for (const [k, v] of params) if (isAttribute(k) && v) out[k] = v
  return out
}

export function filtersOf(params: URLSearchParams): SavedViewFilters {
  return Object.fromEntries(Object.entries(queryOf(params)).map(([k, v]) => [k, String(v)]))
}

export function viewLink(view: SavedView) {
  const f = view.filters
  const next = new URLSearchParams({ view: view.id })
  if (f.kind === "known") next.set("tab", "customers")
  if (f.kind === "visitor") next.set("tab", "visitors")
  if (f.has_open === "true") next.set("open", "1")
  if (f.blocked === "true") next.set("blocked", "1")
  if (f.undeliverable === "true") next.set("undeliverable", "1")
  if (f.sort === "last_seen") next.set("sort", "last_seen")
  if (f.q) next.set("q", f.q)
  if (f.product_inbox_id) next.set("product", f.product_inbox_id)
  if (f.tag_id) next.set("tag_id", f.tag_id)
  for (const [k, v] of Object.entries(f)) if (isAttribute(k)) next.set(k, v)
  return `/contacts?${next}`
}
