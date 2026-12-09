import { planOf } from "@/features/contact/directory"
import type { Contact } from "@/lib/api"

const OPEN_MAIL =
  /^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|aol|icloud|me|mac|proton|protonmail|pm|gmx|web|yandex|ya|mail|inbox|bk|list|zoho|tutanota|tuta|fastmail|hey|qq|163|126|naver|daum|orange|free|laposte|libero|seznam|wp|o2|t-online|freenet|rambler)\./i

export type Company = {
  key: string
  name: string
  domain?: string
  people: Contact[]
  open: number
  plan?: string
  inboxes: { id: string; name: string }[]
  last?: string
  field?: string
}

function companyOf(c: Contact) {
  const v = c.attributes?.company ?? c.attributes?.company_name
  return typeof v === "string" && v.trim() ? v.trim() : undefined
}

function domainOf(c: Contact) {
  for (const email of c.emails) {
    const domain = email.split("@")[1]?.toLowerCase()
    if (domain && !OPEN_MAIL.test(domain)) return domain
  }
  return undefined
}

function later(a: string | undefined, b: string | undefined) {
  if (!a) return b
  if (!b) return a
  return a > b ? a : b
}

export function groupCompanies(people: Contact[]) {
  const named = new Map<string, string>()
  for (const c of people) {
    const company = companyOf(c)
    const domain = domainOf(c)
    if (company && domain && !named.has(domain)) named.set(domain, company)
  }
  const groups = new Map<string, Company>()
  let alone = 0
  for (const c of people) {
    const domain = domainOf(c)
    const name = companyOf(c) ?? (domain ? (named.get(domain) ?? domain) : undefined)
    if (!name) {
      alone++
      continue
    }
    const key = name.toLocaleLowerCase()
    const g = groups.get(key) ?? { key, name, people: [], open: 0, inboxes: [] }
    g.domain ??= domain
    const own = c.attributes?.company
    if (typeof own === "string" && own.trim()) g.field ??= own.trim()
    g.people.push(c)
    g.open += c.activity?.open_conversations ?? 0
    g.plan ??= planOf(c)
    for (const i of c.inboxes) if (!g.inboxes.some((x) => x.id === i.id)) g.inboxes.push(i)
    g.last = later(g.last, c.activity?.last_seen_at)
    groups.set(key, g)
  }
  const companies = [...groups.values()].toSorted(
    (a, b) => b.open - a.open || (b.last ?? "").localeCompare(a.last ?? "") || a.name.localeCompare(b.name)
  )
  return { companies, alone }
}
