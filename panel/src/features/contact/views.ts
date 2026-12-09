import type { SavedView, SavedViewFilters } from "@/lib/api"

export function filtersOf(params: URLSearchParams): SavedViewFilters {
  const out: SavedViewFilters = {}
  const tab = params.get("tab")
  if (tab === "customers") out.kind = "known"
  if (tab === "visitors") out.kind = "visitor"
  if (params.get("open") === "1") out.has_open = "true"
  if (tab === "recent" || params.get("sort") === "last_seen") out.sort = "last_seen"
  const q = params.get("q")?.trim()
  if (q) out.q = q
  const product = params.get("product")
  if (product) out.product_inbox_id = product
  for (const [k, v] of params) if (k.startsWith("attribute.") && v) out[k] = v
  return out
}

export function viewLink(view: SavedView) {
  const f = view.filters
  const next = new URLSearchParams({ view: view.id })
  if (f.kind === "known") next.set("tab", "customers")
  if (f.kind === "visitor") next.set("tab", "visitors")
  if (f.has_open === "true") next.set("open", "1")
  if (f.sort === "last_seen") next.set("sort", "last_seen")
  if (f.q) next.set("q", f.q)
  if (f.product_inbox_id) next.set("product", f.product_inbox_id)
  for (const [k, v] of Object.entries(f)) if (k.startsWith("attribute.")) next.set(k, v)
  return `/contacts?${next}`
}
