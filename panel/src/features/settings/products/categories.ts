import type { InboxFeedbackCategory } from "@/lib/api"

export const MAX_CATEGORIES = 20
export const NAME_MAX = 60

export function categoriesInvalid(list: InboxFeedbackCategory[], locale: string) {
  return (
    list.length < 1 ||
    list.length > MAX_CATEGORIES ||
    !list.some((c) => c.key === "other") ||
    list.some((c) => !c.names[locale]?.trim())
  )
}

export function cleanCategories(list: InboxFeedbackCategory[]): InboxFeedbackCategory[] {
  return list.map((c) => ({
    key: c.key,
    icon: c.icon,
    names: Object.fromEntries(
      Object.entries(c.names)
        .map(([l, n]) => [l, n.trim()] as const)
        .filter(([, n]) => n)
    ),
  }))
}

export function keyFor(name: string, taken: Set<string>) {
  const base =
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^[^a-z]+/, "")
      .replace(/_+$/, "")
      .slice(0, 28) || "category"
  let key = base
  for (let i = 2; taken.has(key); i++) key = `${base}_${i}`
  return key
}
