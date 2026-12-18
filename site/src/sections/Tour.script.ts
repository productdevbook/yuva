document.querySelectorAll<HTMLElement>("[data-tabs]").forEach((root) => {
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
  const select = (tab: HTMLButtonElement) => {
    for (const t of tabs) {
      const on = t === tab
      t.setAttribute("aria-selected", String(on))
      t.tabIndex = on ? 0 : -1
      root.querySelector<HTMLElement>(`#${t.getAttribute("aria-controls")}`)!.hidden = !on
    }
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => select(tab))
    tab.addEventListener("keydown", (e) => {
      const key = e.key
      const next =
        key === "ArrowRight"
          ? i + 1
          : key === "ArrowLeft"
            ? i - 1
            : key === "Home"
              ? 0
              : key === "End"
                ? tabs.length - 1
                : -1
      if (next < 0) return
      e.preventDefault()
      const target = tabs[(next + tabs.length) % tabs.length]!
      select(target)
      target.focus()
    })
  })
})
