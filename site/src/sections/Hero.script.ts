document.querySelectorAll<HTMLButtonElement>("[data-copy-text]").forEach((b) => {
  const label = b.textContent
  b.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(b.dataset.copyText ?? "")
    } catch {
      return
    }
    b.textContent = b.dataset.copied ?? label
    setTimeout(() => (b.textContent = label), 1400)
  })
})
