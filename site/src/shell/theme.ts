export const themeScript = `;(function () {
  var key = "yuva.theme"
  var root = document.documentElement
  function read() {
    try {
      var c = localStorage.getItem(key)
      if (c === "light" || c === "dark") return c
    } catch (e) {}
    return "system"
  }
  function apply(choice) {
    if (choice === "system") root.removeAttribute("data-theme")
    else root.setAttribute("data-theme", choice)
    var dark = choice === "dark" || (choice === "system" && matchMedia("(prefers-color-scheme: dark)").matches)
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) {
      var own = (m.getAttribute("media") || "").indexOf("dark") > -1 ? "#161616" : "#f8f8f6"
      m.setAttribute("content", choice === "system" ? own : dark ? "#161616" : "#f8f8f6")
    })
    document.querySelectorAll("yuva-status").forEach(function (s) {
      s.setAttribute("theme", choice === "system" ? "auto" : choice)
    })
    document.querySelectorAll("[data-theme-choice]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-theme-choice") === choice))
    })
  }
  apply(read())
  document.addEventListener("DOMContentLoaded", function () {
    apply(read())
  })
  document.addEventListener("click", function (e) {
    var b = e.target instanceof Element ? e.target.closest("[data-theme-choice]") : null
    if (!b) return
    var choice = b.getAttribute("data-theme-choice")
    try {
      if (choice === "system") localStorage.removeItem(key)
      else localStorage.setItem(key, choice)
    } catch (e) {}
    apply(choice)
  })
})()`
