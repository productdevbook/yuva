import { useMemo, useState } from "react"

import { useContactDirectory } from "@/features/contact/queries"
import type { Contact } from "@/lib/api"
import { useProduct } from "@/lib/products"

const DISMISSED = "contacts-not-same"

function readDismissed(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(DISMISSED) ?? "[]")
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []
  } catch {
    return []
  }
}

export function mergeLink(a: Contact, b: Contact) {
  const [keep, gone] = (b.activity?.conversations ?? 0) > (a.activity?.conversations ?? 0) ? [b, a] : [a, b]
  return `/contacts/${keep.id}/merge/${gone.id}`
}

export type Pair = { key: string; a: Contact; b: Contact }

function findPairs(people: Contact[], dismissed: string[]) {
  const groups = new Map<string, Contact[]>()
  for (const c of people) {
    const name = c.name.trim().toLocaleLowerCase()
    if (name) groups.set(name, [...(groups.get(name) ?? []), c])
  }
  return [...groups.values()].flatMap((group): Pair[] => {
    const [a, ...rest] = group.toSorted((x, y) => (y.activity?.conversations ?? 0) - (x.activity?.conversations ?? 0))
    return rest.map((b) => ({ key: [a.id, b.id].toSorted().join(":"), a, b })).filter((p) => !dismissed.includes(p.key))
  })
}

export function useDuplicates() {
  const query = useContactDirectory("", {}, useProduct().id, "last_seen")
  const [dismissed, setDismissed] = useState(readDismissed)
  const pairs = useMemo(
    () => findPairs(query.data?.pages.flatMap((p) => p.items) ?? [], dismissed),
    [query.data, dismissed]
  )
  const dismiss = (key: string) => {
    const next = [...dismissed, key]
    setDismissed(next)
    try {
      localStorage.setItem(DISMISSED, JSON.stringify(next))
    } catch {
      // Storage can be blocked; the pair then stays hidden for this page only.
    }
  }
  return { query, pairs, dismiss }
}
