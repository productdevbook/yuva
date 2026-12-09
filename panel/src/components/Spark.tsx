import { cn } from "@/lib/utils"

export function Spark({
  data,
  className,
  area,
  target,
}: {
  data: number[]
  className?: string
  area?: boolean
  target?: number
}) {
  if (data.length < 2) return null
  const all = target === undefined ? data : [...data, target]
  const min = Math.min(...all) * 0.9
  const span = Math.max(...all) - min || 1
  const y = (v: number) => 28 - ((v - min) / span) * 26
  const line = data.map((v, i) => `${(i / (data.length - 1)) * 100},${y(v)}`).join(" ")
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden className={cn("h-8 w-24 text-chart-2", className)}>
      {area && <polygon points={`0,32 ${line} 100,32`} fill="currentColor" opacity={0.1} />}
      {target !== undefined && (
        <line
          x1={0}
          x2={100}
          y1={y(target)}
          y2={y(target)}
          stroke="currentColor"
          strokeOpacity={0.6}
          strokeWidth={1}
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
        />
      )}
      <polyline
        points={line}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
