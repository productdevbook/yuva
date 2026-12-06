import type { Inbox } from "@/lib/api"

const GENERIC = new Set(["mail", "email", "inbox", "support", "help", "team"])

function words(name: string) {
  const all = name
    .toLocaleLowerCase()
    .replace(/e-mail/g, "email")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
  while (all.length > 1 && GENERIC.has(all[all.length - 1])) all.pop()
  return all.join(" ")
}

export function suggestionFor(name: string, products: Inbox[]) {
  const mail = words(name)
  const matches = mail ? products.filter((p) => words(p.name) === mail) : []
  return matches.length === 1 ? matches[0] : undefined
}
