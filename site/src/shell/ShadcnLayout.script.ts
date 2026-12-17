const syncKey = "yuva:shadcn-pm"
const stored = () => {
  try {
    return localStorage.getItem(syncKey)
  } catch {
    return null
  }
}
const select = (root: HTMLElement, value: string) => {
  for (const tab of root.querySelectorAll<HTMLElement>("[data-tab]"))
    tab.setAttribute("aria-selected", String(tab.dataset.tab === value))
  for (const panel of root.querySelectorAll<HTMLElement>("[data-panel]")) panel.hidden = panel.dataset.panel !== value
}
const roots = [...document.querySelectorAll<HTMLElement>("[data-tabs]")]
for (const root of roots) {
  const saved = root.dataset.sync ? stored() : null
  if (saved && root.querySelector(`[data-tab="${saved}"]`)) select(root, saved)
  root.addEventListener("click", (event) => {
    const tab = (event.target as Element).closest<HTMLElement>("[data-tab]")
    if (!tab || !root.contains(tab)) return
    const value = tab.dataset.tab!
    select(root, value)
    if (!root.dataset.sync) return
    try {
      localStorage.setItem(syncKey, value)
    } catch {}
    for (const other of roots) if (other !== root && other.dataset.sync) select(other, value)
  })
}
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-copy-code]")) {
  const label = button.textContent
  button.addEventListener("click", async () => {
    const text = button.closest("[data-code]")?.querySelector("pre")?.innerText ?? ""
    await navigator.clipboard.writeText(text)
    button.textContent = document.querySelector<HTMLElement>(".docs-content")?.dataset.copied ?? "Copied"
    setTimeout(() => (button.textContent = label), 1400)
  })
}
