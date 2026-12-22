import { useMemo } from "react"

import { useContactCounts } from "@/features/contact/peopleQueries"
import { useContactDirectory } from "@/features/contact/queries"
import { queryOf } from "@/features/contact/views"
import { useAddress } from "@/hooks/use-address"
import { useDebounced } from "@/hooks/use-debounced"
import { ApiError, type Contact } from "@/lib/api"
import { useProduct } from "@/lib/products"

export const TABS = ["all", "customers", "visitors"] as const
export type PeopleTab = (typeof TABS)[number] | "recent" | "duplicates" | "companies"

export const CHECKS = ["open", "blocked", "undeliverable"] as const

function attribute(c: Contact, key: string) {
  const v = c.attributes?.[key]
  return typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : undefined
}

export function planOf(c: Contact) {
  return attribute(c, "plan")
}

function choices(values: (string | undefined)[], chosen: string) {
  return [...new Set([...values, chosen].filter((v) => v !== undefined && v !== ""))].toSorted() as string[]
}

export function useDirectory() {
  const { params, set } = useAddress()
  const product = useProduct().id
  const raw = params.get("tab")
  const tab: PeopleTab =
    raw === "recent" || raw === "duplicates" || raw === "companies" ? raw : (TABS.find((x) => x === raw) ?? "all")
  const value = (key: string) => params.get(key) ?? ""
  const matching = { ...queryOf(params), product_inbox_id: product || undefined }
  const q = useDebounced(matching.q ?? "", 250)
  const asked = { ...matching, q: q || undefined }
  const query = useContactDirectory(asked)
  const counts = useContactCounts(asked)
  const people = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data])
  const filters = [
    ...CHECKS.filter((f) => value(f) === "1"),
    ...(matching.tag_id ? ["tag_id"] : []),
    ...Object.keys(matching).filter((k) => k.startsWith("attribute.")),
  ]
  const { error } = query
  const refused = error instanceof ApiError && error.status === 400 && !error.detail?.startsWith("q ") ? error : null
  return {
    query,
    counts: counts.data,
    people,
    tab,
    recent: matching.sort === "last_seen",
    product,
    matching,
    refused,
    q: value("q"),
    value,
    set,
    plans: choices(people.map(planOf), value("attribute.plan")),
    countries: choices(
      people.map((c) => attribute(c, "country")),
      value("attribute.country")
    ),
    filters,
    narrowed: !!q || filters.length > 0,
    clear: () => set(Object.fromEntries([...filters, "q"].map((f) => [f, ""]))),
  }
}

export type Directory = ReturnType<typeof useDirectory>
