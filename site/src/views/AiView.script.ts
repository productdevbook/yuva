const form = document.querySelector<HTMLFormElement>("[data-ai]")
const own = form?.querySelector<HTMLElement>("[data-own]")
const input = form?.querySelector<HTMLInputElement>("[data-server]")
const hosted = "https://app.useyuva.com"

function server() {
  const mode = form?.querySelector<HTMLInputElement>('input[name="server"]:checked')?.value
  if (mode !== "own") return hosted
  const raw = (input?.value ?? "")
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/mcp$/, "")
  if (!raw) return "https://support.example.com"
  return /^https?:\/\//.test(raw) ? raw : `https://${raw}`
}

function render() {
  const mode = form?.querySelector<HTMLInputElement>('input[name="server"]:checked')?.value
  own?.classList.toggle("hidden", mode !== "own")
  const url = server()
  form?.querySelectorAll<HTMLElement>("[data-template]").forEach((el) => {
    el.textContent = el.dataset.template!.replaceAll("{server}", url)
  })
  const picked = form?.querySelector<HTMLInputElement>('input[name="assistant"]:checked')?.value
  form?.querySelectorAll<HTMLElement>("[data-panel]").forEach((el) => {
    el.classList.toggle("hidden", el.dataset.panel !== picked)
  })
}

form?.addEventListener("submit", (e) => e.preventDefault())
form?.addEventListener("change", render)
input?.addEventListener("input", render)
render()

async function copy(el: HTMLElement, text: string) {
  await navigator.clipboard.writeText(text)
  const before = el.textContent
  el.textContent = el.dataset.done ?? ""
  setTimeout(() => (el.textContent = before), 1400)
}
document.querySelectorAll<HTMLElement>("[data-copy-from]").forEach((el) => {
  el.addEventListener("click", () => {
    const sel = el.dataset.copyFrom
    const src = sel ? document.querySelector<HTMLElement>(sel) : el.parentElement?.querySelector<HTMLElement>("pre")
    if (src) void copy(el, src.textContent ?? "")
  })
})
document.querySelectorAll<HTMLElement>("[data-copy]").forEach((el) => {
  el.addEventListener("click", () => void copy(el, el.dataset.copy!))
})
