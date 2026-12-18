document.querySelectorAll<HTMLButtonElement>("[data-copy-link]").forEach((el) => {
  el.addEventListener("click", async () => {
    await navigator.clipboard.writeText(el.dataset.copyLink!)
    const before = el.textContent
    el.textContent = el.dataset.done ?? ""
    setTimeout(() => (el.textContent = before), 1400)
  })
})
