const key = "yuva:docs-nav"
const read = (): string[] => {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(key) ?? "[]")
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}
const write = (keys: string[]) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(keys))
  } catch {}
}
const groups = [...document.querySelectorAll<HTMLDetailsElement>("[data-docs-nav] details[data-group]")]
const opened = new Set(read())
for (const d of groups) if (opened.has(d.dataset.group!)) d.open = true
for (const d of groups) {
  d.querySelector("summary")?.addEventListener("click", () => {
    const k = d.dataset.group!
    const next = new Set(read())
    if (d.open) next.delete(k)
    else next.add(k)
    write([...next])
    for (const o of groups) if (o !== d && o.dataset.group === k) o.open = !d.open
  })
}
