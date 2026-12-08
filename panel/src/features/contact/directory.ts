import { useLingui } from "@lingui/react/macro"
import { useMemo } from "react"

import { useContactDirectory } from "@/features/contact/queries"
import { useAddress } from "@/hooks/use-address"
import { useDebounced } from "@/hooks/use-debounced"
import type { Contact } from "@/lib/api"
import { useProduct } from "@/lib/products"

export const TABS = ["all", "customers", "visitors"] as const
export type PeopleTab = (typeof TABS)[number] | "recent" | "duplicates" | "companies"

export const FILTERS = ["plan", "country", "open", "blocked", "undeliverable"] as const

function attribute(c: Contact, key: string) {
  const v = c.attributes?.[key]
  return typeof v === "string" && v.trim() ? v.trim() : undefined
}

export function planOf(c: Contact) {
  return attribute(c, "plan")
}

function countryOf(c: Contact, locale: string) {
  const region = c.locale?.split(/[-_]/).find((part, i) => i > 0 && /^([a-z]{2}|\d{3})$/i.test(part))
  const own = attribute(c, "country")
  if (own || !region) return own
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(region.toUpperCase())
  } catch {
    return undefined
  }
}

function choices(values: (string | undefined)[], chosen: string) {
  return [...new Set([...values, chosen].filter((v) => v !== undefined && v !== ""))].toSorted() as string[]
}

export function useDirectory() {
  const { i18n } = useLingui()
  const { params, set } = useAddress()
  const product = useProduct().id
  const raw = params.get("tab")
  const tab: PeopleTab =
    raw === "recent" || raw === "duplicates" || raw === "companies" ? raw : (TABS.find((x) => x === raw) ?? "all")
  const value = (key: string) => params.get(key) ?? ""
  const q = useDebounced(value("q").trim(), 250)
  const recent = tab === "recent" || value("sort") === "last_seen"
  const query = useContactDirectory(
    q,
    { kind: tab === "customers" ? "known" : tab === "visitors" ? "visitor" : undefined, open: value("open") === "1" },
    product,
    recent ? "last_seen" : "created"
  )
  const loaded = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data])
  const people = loaded.filter(
    (c) =>
      (!value("plan") || planOf(c) === value("plan")) &&
      (!value("country") || countryOf(c, i18n.locale) === value("country")) &&
      (value("blocked") !== "1" || c.blocked) &&
      (value("undeliverable") !== "1" || c.undeliverable.length > 0)
  )
  return {
    query,
    people,
    tab,
    recent,
    q: value("q"),
    value,
    set,
    plans: choices(loaded.map(planOf), value("plan")),
    countries: choices(
      loaded.map((c) => countryOf(c, i18n.locale)),
      value("country")
    ),
    narrowed: !!q || FILTERS.some((f) => value(f)),
    partly: people.length < loaded.length && query.hasNextPage,
    clear: () => set(Object.fromEntries([...FILTERS, "q"].map((f) => [f, ""]))),
  }
}

export type Directory = ReturnType<typeof useDirectory>
