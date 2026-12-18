const flash = (el: HTMLElement) => {
  const target = el.querySelector<HTMLElement>("[data-label]") ?? el
  const before = target.textContent
  target.textContent = el.dataset.done ?? ""
  setTimeout(() => (target.textContent = before), 1400)
}
document.querySelectorAll<HTMLElement>("[data-copy-url]").forEach((el) => {
  el.addEventListener("click", async () => {
    const svg = await (await fetch(el.dataset.copyUrl!)).text()
    await navigator.clipboard.writeText(svg)
    flash(el)
  })
})
document.querySelectorAll<HTMLElement>("[data-copy-text]").forEach((el) => {
  el.addEventListener("click", async () => {
    await navigator.clipboard.writeText(el.dataset.copyText!)
    flash(el)
  })
})
