const logo = document.querySelector<HTMLElement>("[data-logo]")
const menu = document.querySelector<HTMLElement>("[data-logo-menu]")
if (logo && menu) {
  const items = () => [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')]
  const close = () => {
    if (menu.hidden) return
    menu.hidden = true
    logo.focus({ preventScroll: true })
  }
  logo.addEventListener("contextmenu", (e) => {
    e.preventDefault()
    const r = logo.getBoundingClientRect()
    const x = e.clientX || r.left
    const y = e.clientY || r.bottom + 6
    menu.hidden = false
    menu.style.left = `${Math.min(x, window.innerWidth - menu.offsetWidth - 8)}px`
    menu.style.top = `${Math.min(y, window.innerHeight - menu.offsetHeight - 8)}px`
    items()[0]?.focus()
  })
  menu.addEventListener("keydown", (e) => {
    const list = items()
    const i = list.indexOf(document.activeElement as HTMLElement)
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      const step = e.key === "ArrowDown" ? 1 : -1
      list[(i + step + list.length) % list.length]?.focus()
    } else if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault()
      close()
    }
  })
  menu.querySelectorAll<HTMLElement>("[data-copy-url]").forEach((el) => {
    el.addEventListener("click", async () => {
      const svg = await (await fetch(el.dataset.copyUrl!)).text()
      await navigator.clipboard.writeText(svg)
      const label = el.querySelector("span:last-child")!
      const before = label.textContent
      label.textContent = el.dataset.done ?? ""
      setTimeout(() => {
        label.textContent = before
        close()
      }, 900)
    })
  })
  document.addEventListener("pointerdown", (e) => {
    if (!menu.contains(e.target as Node)) close()
  })
  window.addEventListener("scroll", close, { passive: true })
  window.addEventListener("resize", close)
}
document.querySelectorAll<HTMLDetailsElement>("[data-menu]").forEach((d) => {
  d.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("nav a")) d.open = false
  })
})

const items = [...document.querySelectorAll<HTMLElement>("[data-nav-item]")]
const parts = (item: HTMLElement) => ({
  trigger: item.querySelector<HTMLButtonElement>("[data-nav-trigger]")!,
  panel: item.querySelector<HTMLElement>("[id^='menu-']")!,
})
const setOpen = (item: HTMLElement, open: boolean) => {
  const { trigger, panel } = parts(item)
  trigger.setAttribute("aria-expanded", String(open))
  panel.hidden = !open
}
const closeAll = (except?: HTMLElement) => items.forEach((i) => i !== except && setOpen(i, false))
const canHover = window.matchMedia("(hover: hover)")
const timers = new Map<HTMLElement, number>()
items.forEach((item) => {
  const { trigger, panel } = parts(item)
  trigger.addEventListener("click", () => {
    const open = trigger.getAttribute("aria-expanded") !== "true"
    closeAll(item)
    setOpen(item, open)
  })
  trigger.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      closeAll(item)
      setOpen(item, true)
      panel.querySelector<HTMLElement>("a")?.focus()
    }
  })
  item.addEventListener("pointerenter", (e) => {
    if (e.pointerType !== "mouse" || !canHover.matches) return
    clearTimeout(timers.get(item))
    closeAll(item)
    setOpen(item, true)
  })
  item.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse") return
    timers.set(
      item,
      window.setTimeout(() => setOpen(item, false), 150)
    )
  })
  item.addEventListener("focusout", (e) => {
    if (!item.contains(e.relatedTarget as Node | null)) setOpen(item, false)
  })
  item.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setOpen(item, false)
      trigger.focus()
    }
  })
})
document.addEventListener("pointerdown", (e) => {
  if (!(e.target as HTMLElement).closest("[data-nav-item]")) closeAll()
})
