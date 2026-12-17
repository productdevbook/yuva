document.querySelectorAll<HTMLElement>(".docs-content :is(h2, h3)[id]").forEach((h) => {
  const a = document.createElement("a")
  a.href = `#${h.id}`
  a.className = "heading-anchor"
  a.setAttribute("aria-hidden", "true")
  a.tabIndex = -1
  a.textContent = "#"
  h.append(a)
})
const article = document.querySelector<HTMLElement>(".docs-content")
const labels: Record<string, string> = {
  sh: "Shell",
  bash: "Shell",
  yaml: "YAML",
  yml: "YAML",
  json: "JSON",
  nginx: "nginx",
  go: "Go",
  swift: "Swift",
  kotlin: "Kotlin",
  html: "HTML",
  js: "JavaScript",
  ts: "TypeScript",
  sql: "SQL",
}
article?.querySelectorAll<HTMLPreElement>("pre.astro-code").forEach((pre) => {
  const frame = document.createElement("div")
  frame.className = "code-frame"
  const bar = document.createElement("div")
  bar.className = "code-bar"
  const lang = pre.dataset.language ?? ""
  const name = document.createElement("span")
  name.textContent = labels[lang] ?? (lang === "plaintext" ? "" : lang)
  const button = document.createElement("button")
  button.type = "button"
  button.textContent = article.dataset.copy ?? "Copy"
  button.addEventListener("click", async () => {
    await navigator.clipboard.writeText(pre.innerText)
    button.textContent = article.dataset.copied ?? "Copied"
    setTimeout(() => (button.textContent = article.dataset.copy ?? "Copy"), 1400)
  })
  bar.append(name, button)
  pre.replaceWith(frame)
  frame.append(bar, pre)
})
