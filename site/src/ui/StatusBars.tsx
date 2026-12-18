import { clsx } from "clsx"
import { bars, GAP, PITCH, type BarTone } from "#app/lib/statusBars"
import { useHead } from "@hamur/adapter-react"
import script from "./StatusBars.script.ts?script"

interface Props {
  marks: Record<number, BarTone>
  off?: number
  className?: string
}

export default function StatusBars(props: Props) {
  const count = 90
  const paths = bars(props.marks, count, props.off)
  const tones = Object.keys(paths) as BarTone[]
  const fill = (t: BarTone) =>
    t === "off" ? "color-mix(in srgb, var(--ink-faint) 28%, transparent)" : `var(--st-${t})`
  useHead({ script: [script] })
  return (
    <svg
      viewBox={`0 0 ${count * PITCH - GAP} 8`}
      shapeRendering="crispEdges"
      className={clsx("block h-auto w-full", props.className)}
      data-fit=""
      data-count={count}
      data-pitch={PITCH}
      data-gap={GAP}
      aria-hidden="true"
    >
      {tones.map((t) => paths[t] && <path key={t} d={paths[t]} style={{ fill: fill(t) }} />)}
    </svg>
  )
}
