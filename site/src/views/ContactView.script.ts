const form = document.querySelector<HTMLFormElement>("[data-composer]")
const link = form?.querySelector<HTMLAnchorElement>("[data-mail]")
const message = form?.querySelector<HTMLElement>("[data-message]")
form?.addEventListener("change", (e) => {
  const input = e.target as HTMLInputElement
  if (message) message.textContent = input.dataset.text ?? ""
  if (link?.dataset.mail)
    link.href = `mailto:${link.dataset.mail}?subject=${encodeURIComponent(`Yuva: ${input.value}`)}`
})
form?.addEventListener("submit", (e) => e.preventDefault())
document.querySelectorAll<HTMLElement>("[data-copy]").forEach((el) => {
  el.addEventListener("click", async () => {
    await navigator.clipboard.writeText(el.dataset.copy!)
    const before = el.textContent
    el.textContent = el.dataset.done ?? ""
    setTimeout(() => (el.textContent = before), 1400)
  })
})
