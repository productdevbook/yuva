document.querySelectorAll<HTMLDetailsElement>("[data-shell-menu]").forEach((d) => {
  d.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("a")) d.open = false
  })
})

const toc = document.querySelector<HTMLElement>("[data-toc]")
const entries = [...(toc?.querySelectorAll<HTMLAnchorElement>('a[href^="#"]') ?? [])]
  .map((link) => ({ link, heading: document.getElementById(decodeURIComponent(link.hash.slice(1))) }))
  .filter((e): e is { link: HTMLAnchorElement; heading: HTMLElement } => e.heading !== null)
if (entries.length) {
  let active: HTMLAnchorElement | undefined
  let queued = false
  const update = () => {
    queued = false
    const bottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
    let pick = entries[0]!
    for (const e of entries) if (e.heading.getBoundingClientRect().top <= 120) pick = e
    if (bottom) pick = entries[entries.length - 1]!
    if (pick.link === active) return
    active?.removeAttribute("aria-current")
    active = pick.link
    active.setAttribute("aria-current", "location")
  }
  const schedule = () => {
    if (queued) return
    queued = true
    requestAnimationFrame(update)
  }
  addEventListener("scroll", schedule, { passive: true })
  addEventListener("resize", schedule, { passive: true })
  update()
}
