import type { Contact } from "@/lib/api"

function cell(v: string | number) {
  const s = typeof v === "string" && /^[=+\-@]/.test(v) ? `'${v}` : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export function peopleCsv(people: Contact[], head: string[]) {
  const rows = people.map((c) => [
    c.name,
    c.emails.join(" "),
    c.external_ids.map((x) => x.external_id).join(" "),
    c.inboxes.map((i) => i.name).join(", "),
    typeof c.attributes?.plan === "string" ? c.attributes.plan : "",
    c.activity?.conversations ?? 0,
    c.activity?.open_conversations ?? 0,
    c.activity?.last_seen_at ?? "",
    c.created_at,
  ])
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n")
}

export function saveCsv(text: string, name: string) {
  const url = URL.createObjectURL(new Blob(["﻿", text], { type: "text/csv;charset=utf-8" }))
  const a = document.createElement("a")
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
