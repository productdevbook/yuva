document.addEventListener("click", (e) => {
  document.querySelectorAll<HTMLDetailsElement>("details[data-lang][open]").forEach((d) => {
    if (!d.contains(e.target as Node)) d.open = false
  })
})
