import { useMemo } from "react"

import { useContactCounts, type Attributes } from "@/features/contact/peopleQueries"
import { useContactDirectory } from "@/features/contact/queries"
import { useAddress } from "@/hooks/use-address"
import { useDebounced } from "@/hooks/use-debounced"
import type { Contact } from "@/lib/api"
import { useProduct } from "@/lib/products"

export const TABS = ["all", "customers", "visitors"] as const
export type PeopleTab = (typeof TABS)[number] | "recent" | "duplicates" | "companies"

export const CHECKS = ["open", "blocked", "undeliverable"] as const

const ATTRIBUTE = /^attribute\.[A-Za-z0-9_.-]{1,64}$/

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
  const q = useDebounced(value("q").trim(), 250)
  const recent = tab === "recent" || value("sort") === "last_seen"
  const pairs = [...params.entries()].filter(([k, v]) => ATTRIBUTE.test(k) && v)
  const key = pairs.map(([k, v]) => `${k}=${v}`).join("&")
  const attributes = useMemo(() => Object.fromEntries(new URLSearchParams(key)) as Attributes, [key])
  const query = useContactDirectory(
    q,
    { kind: tab === "customers" ? "known" : tab === "visitors" ? "visitor" : undefined, open: value("open") === "1" },
    product,
    recent ? "last_seen" : "created",
    attributes
  )
  const counts = useContactCounts(q, product, attributes)
  const loaded = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data])
  const people = loaded.filter(
    (c) => (value("blocked") !== "1" || c.blocked) && (value("undeliverable") !== "1" || c.undeliverable.length > 0)
  )
  const filters = [...CHECKS.filter((f) => value(f)), ...Object.keys(attributes)]
  return {
    query,
    counts: counts.data,
    people,
    tab,
    recent,
    product,
    q: value("q"),
    value,
    set,
    attributes,
    plans: choices(loaded.map(planOf), value("attribute.plan")),
    countries: choices(
      loaded.map((c) => attribute(c, "country")),
      value("attribute.country")
    ),
    filters,
    narrowed: !!q || filters.length > 0,
    partly: people.length < loaded.length && query.hasNextPage,
    clear: () => set(Object.fromEntries([...filters, "q"].map((f) => [f, ""]))),
  }
}

export type Directory = ReturnType<typeof useDirectory>
