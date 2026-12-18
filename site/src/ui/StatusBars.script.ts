const fit = () => {
  document.querySelectorAll<SVGSVGElement>("svg[data-fit]").forEach((svg) => {
    const count = Number(svg.dataset.count)
    const pitch = Number(svg.dataset.pitch)
    const gap = Number(svg.dataset.gap)
    const rows = svg.viewBox.baseVal.height
    const width = svg.getBoundingClientRect().width
    if (!width) return
    const shown = Math.max(1, Math.min(count, Math.floor(width / 7)))
    svg.setAttribute("viewBox", `${(count - shown) * pitch} 0 ${shown * pitch - gap} ${rows}`)
  })
}
addEventListener("resize", fit)
fit()
