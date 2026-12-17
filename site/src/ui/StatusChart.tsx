import type { CSSProperties } from "react"
import { chart, GAP, PITCH, type ChartKey } from "#app/lib/statusBars"

interface Props {
  rows: number[]
}

export default function StatusChart(props: Props) {
  const height = 10
  const paths = chart(props.rows, height)
  const count = props.rows.length
  const keys = Object.keys(paths) as ChartKey[]
  const style: Record<ChartKey, CSSProperties> = {
    solid: { fill: "var(--brand)" },
    solidSlow: { fill: "var(--st-warn)" },
    wash: { fill: "var(--brand)", fillOpacity: 0.13 },
    washSlow: { fill: "var(--st-warn)", fillOpacity: 0.13 },
    off: { fill: "color-mix(in srgb, var(--ink-faint) 28%, transparent)" },
  }
  return (
    <svg
      viewBox={`0 0 ${count * PITCH - GAP} ${height * PITCH - GAP}`}
      shapeRendering="crispEdges"
      className="block h-auto w-full"
      data-fit=""
      data-count={count}
      data-pitch={PITCH}
      data-gap={GAP}
      aria-hidden="true"
    >
      {keys.map((k) => paths[k] && <path key={k} d={paths[k]} style={style[k]} />)}
    </svg>
  )
}
