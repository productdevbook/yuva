const root = document.querySelector<HTMLElement>("[data-template]")
if (root) {
  const frame = root.querySelector<HTMLIFrameElement>("[data-frame]")!
  const note = root.querySelector<HTMLElement>("[data-dark-note]")!
  const darkButton = root.querySelector<HTMLButtonElement>('[data-scheme="dark"]')!
  const press = (attr: string, value: string) =>
    root
      .querySelectorAll<HTMLButtonElement>(`[${attr}]`)
      .forEach((b) => b.setAttribute("aria-pressed", String(b.getAttribute(attr) === value)))

  root.querySelectorAll<HTMLButtonElement>("[data-width]").forEach((b) =>
    b.addEventListener("click", () => {
      const phone = b.dataset.width === "phone"
      frame.style.maxWidth = phone ? "375px" : ""
      press("data-width", b.dataset.width!)
    })
  )
  root.querySelectorAll<HTMLButtonElement>("[data-scheme]").forEach((b) =>
    b.addEventListener("click", () => {
      frame.style.colorScheme = b.dataset.scheme!
      press("data-scheme", b.dataset.scheme!)
    })
  )

  // Embedded documents follow the iframe's color-scheme only in some browsers; probe once.
  const probe = document.createElement("iframe")
  probe.setAttribute("sandbox", "allow-same-origin")
  probe.setAttribute("aria-hidden", "true")
  probe.tabIndex = -1
  probe.style.cssText =
    "position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;border:0;color-scheme:dark"
  probe.srcdoc = '<!doctype html><meta name="color-scheme" content="light dark">'
  probe.addEventListener("load", () => {
    let follows = false
    try {
      follows = probe.contentWindow!.matchMedia("(prefers-color-scheme: dark)").matches
    } catch {
      follows = false
    }
    probe.remove()
    if (!follows) {
      darkButton.disabled = true
      note.hidden = false
    }
  })
  document.body.append(probe)

  const key = "yuva-server"
  const form = root.querySelector<HTMLFormElement>("[data-server]")!
  const input = form.querySelector<HTMLInputElement>("[data-server-input]")!
  const error = form.querySelector<HTMLElement>("[data-server-error]")!
  try {
    input.value = localStorage.getItem(key) ?? ""
  } catch {
    input.value = ""
  }
  const parse = (raw: string) => {
    try {
      const url = new URL(raw.trim())
      if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) return null
      return `${url.origin}${url.pathname.replace(/\/+$/, "")}`
    } catch {
      return null
    }
  }
  input.addEventListener("input", () => (error.hidden = true))
  form.addEventListener("submit", (event) => {
    event.preventDefault()
    const base = parse(input.value)
    if (!base) {
      error.hidden = false
      input.setAttribute("aria-invalid", "true")
      input.focus()
      return
    }
    input.removeAttribute("aria-invalid")
    try {
      localStorage.setItem(key, base)
    } catch {}
    const query = new URLSearchParams({ template: root.dataset.slug!, locale: root.dataset.locale! })
    window.open(`${base}/broadcasts/designs/new?${query}`, "_blank", "noopener")
  })
}
