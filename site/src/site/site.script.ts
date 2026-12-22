type Pick = { name: string; value: string; button: HTMLElement }

const selectedAttr = (b: Element) => (b.getAttribute("role") === "tab" ? "aria-selected" : "aria-pressed")

function pick(group: HTMLElement, button: HTMLElement) {
  const name = group.dataset.pick!
  const value = button.dataset.value!
  group.querySelectorAll<HTMLElement>("[data-value]").forEach((b) => {
    if (b.closest("[data-pick]") === group) b.setAttribute(selectedAttr(b), String(b === button))
  })
  document.querySelectorAll<HTMLElement>(`[data-for="${name}"]`).forEach((el) => {
    el.hidden = !(el.dataset.when ?? "").split(" ").includes(value)
  })
  document.querySelectorAll<HTMLElement>(`[data-state="${name}"]`).forEach((el) => (el.dataset.v = value))
  document.dispatchEvent(new CustomEvent<Pick>("site:pick", { detail: { name, value, button } }))
}

document.querySelectorAll<HTMLElement>("[data-pick]").forEach((group) => {
  group.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("[data-value]")
    if (b && b.closest("[data-pick]") === group) pick(group, b)
  })
  if (group.getAttribute("role") !== "tablist") return
  group.addEventListener("keydown", (e) => {
    const tabs = [...group.querySelectorAll<HTMLElement>('[role="tab"]')]
    const i = tabs.indexOf(document.activeElement as HTMLElement)
    if (i < 0) return
    const rtl = getComputedStyle(group).direction === "rtl"
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, Home: -i, End: tabs.length - 1 - i }[e.key]
    if (step === undefined) return
    e.preventDefault()
    const next = tabs[(i + step + tabs.length) % tabs.length]!
    next.focus()
    pick(group, next)
  })
})

document.addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLElement>("[data-copy]")
  if (!b) return
  const box = b.closest(".code")
  const pre = [...(box?.querySelectorAll<HTMLElement>("pre") ?? [])].find((p) => !p.hidden)
  if (!pre) return
  const label = b.querySelector<HTMLElement>("[data-label]")
  navigator.clipboard.writeText(pre.textContent ?? "").then(
    () => {
      if (!label) return
      label.textContent = b.dataset.copied ?? ""
      setTimeout(() => (label.textContent = b.dataset.copy ?? ""), 1400)
    },
    () => {}
  )
})

document.querySelectorAll<HTMLElement>("[data-toggle]").forEach((b) =>
  b.addEventListener("click", () => {
    const on = b.getAttribute("aria-pressed") !== "true"
    b.setAttribute("aria-pressed", String(on))
    document
      .querySelectorAll<HTMLElement>(`[data-state="${b.dataset.toggle}"]`)
      .forEach((el) => (el.dataset.v = on ? "on" : "off"))
  })
)

document.addEventListener("click", (e) => {
  document.querySelectorAll<HTMLDetailsElement>("details[data-close][open]").forEach((d) => {
    if (!d.contains(e.target as Node) || (e.target as Element).closest("a")) d.open = false
  })
})

const letters = document.querySelector<HTMLElement>("[data-letters]")
if (letters) {
  const count = () => {
    const waiting = [...letters.querySelectorAll<HTMLElement>("[data-ch]")].filter(
      (l) => l.getAttribute("aria-pressed") !== "true"
    )
    document.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
      const ch = el.dataset.count
      el.textContent = String(waiting.filter((l) => ch === "all" || l.dataset.ch === ch).length)
    })
  }
  letters.addEventListener("click", (e) => {
    const l = (e.target as Element).closest<HTMLElement>("[data-ch]")
    if (!l) return
    const done = l.getAttribute("aria-pressed") !== "true"
    l.setAttribute("aria-pressed", String(done))
    l.setAttribute("aria-label", (done ? l.dataset.labelDone : l.dataset.labelWait) ?? "")
    count()
  })
  document.addEventListener("site:pick", (e) => {
    const { name, value } = (e as CustomEvent<Pick>).detail
    if (name !== "from") return
    letters.querySelectorAll<HTMLElement>("[data-ch]").forEach((l) => {
      l.style.opacity = value === "all" || l.dataset.ch === value ? "1" : ".3"
    })
  })
}

const xch = document.querySelector<HTMLElement>("[data-steps]")
if (xch) {
  const parts = [...xch.querySelectorAll<HTMLElement>("[data-step]")]
  const next = xch.querySelector<HTMLButtonElement>("[data-next]")!
  const labels = JSON.parse(next.dataset.labels ?? "[]") as string[]
  const n = xch.querySelector<HTMLElement>("[data-n]")
  const go = (st: number) => {
    parts.forEach((p) => {
      const i = Number(p.dataset.step)
      p.className =
        p.className.replace(/ ?\b(done|cur|todo)\b/g, "") + " " + (i < st ? "done" : i === st ? "cur" : "todo")
    })
    next.textContent = labels[st] ?? ""
    if (n) n.textContent = String(st + 1)
    xch.dataset.st = String(st)
  }
  next.addEventListener("click", () => {
    const st = Number(xch.dataset.st ?? 0)
    go(st >= 3 ? 0 : st + 1)
  })
  xch.querySelector("[data-send]")?.addEventListener("click", () => go(3))
}

const rate = document.querySelector<HTMLElement>("[data-rate]")
rate?.addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>("button[data-base]")
  if (!b) return
  const on = b.getAttribute("aria-pressed") !== "true"
  rate.querySelectorAll<HTMLButtonElement>("button[data-base]").forEach((x) => {
    const pressed = x === b && on
    x.setAttribute("aria-pressed", String(pressed))
    const out = x.querySelector<HTMLElement>("[data-num]")
    if (out) out.textContent = String(Number(x.dataset.base) + (pressed ? 1 : 0))
  })
})

document.addEventListener("site:pick", (e) => {
  const { name, button } = (e as CustomEvent<Pick>).detail
  if (name === "inst") {
    const devs = document.querySelector<HTMLElement>("[data-devs]")
    const web = (devs?.dataset.devs ?? "").split(" ").includes(button.dataset.value ?? "")
    devs?.querySelector(".browser")?.classList.toggle("dim", !web)
    devs?.querySelector(".iphone")?.classList.toggle("dim", web)
  }
  if (name === "lang") {
    document
      .querySelectorAll<HTMLElement>("[data-lang-code]")
      .forEach((el) => (el.textContent = button.dataset.value ?? ""))
    document
      .querySelectorAll<HTMLElement>("[data-lang-name]")
      .forEach((el) => (el.textContent = button.getAttribute("aria-label") ?? ""))
  }
  if (name === "topic") {
    const value = button.dataset.value
    const match = (p: HTMLElement) => value === "all" || p.dataset.topic === value
    const pfs = [...document.querySelectorAll<HTMLElement>(".pf[data-topic]")]
    const first = pfs.findIndex(match)
    pfs.forEach((p, i) => (p.hidden = i !== first))
    document.querySelectorAll<HTMLElement>(".pc[data-topic]").forEach((p, i) => (p.hidden = !match(p) || i === first))
  }
})
