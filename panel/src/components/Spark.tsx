import { cn } from "@/lib/utils"

export function Spark({ data, className, area }: { data: number[]; className?: string; area?: boolean }) {
  if (data.length < 2) return null
  const min = Math.min(...data) * 0.9
  const span = Math.max(...data) - min || 1
  const line = data.map((v, i) => `${(i / (data.length - 1)) * 100},${28 - ((v - min) / span) * 26}`).join(" ")
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden className={cn("h-8 w-24 text-chart-2", className)}>
      {area && <polygon points={`0,32 ${line} 100,32`} fill="currentColor" opacity={0.1} />}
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
