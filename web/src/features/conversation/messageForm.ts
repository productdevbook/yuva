import type { MessageCreate } from "@/lib/api"

export function messageForm(body: MessageCreate, files: File[]) {
  const form = new FormData()
  for (const [k, v] of Object.entries(body)) {
    if (v === undefined) continue
    if (Array.isArray(v)) {
      if (v.length === 0 && k === "cc") form.append(k, "")
      for (const x of v) form.append(k, String(x))
    } else if (k === "then") form.append(k, JSON.stringify(v))
    else if (v !== "") form.append(k, String(v))
  }
  for (const f of files) form.append("files", f, f.name)
  return form
}
