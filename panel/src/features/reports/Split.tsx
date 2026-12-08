import { cn } from "@/lib/utils"

type Part = { key: string; value: number; color: string; icon: React.ReactNode; text: string; shown: string }

export function Split({ label, parts, after }: { label: string; parts: Part[]; after?: React.ReactNode }) {
  const total = parts.reduce((n, p) => n + p.value, 0) || 1
  return (
    <div className="flex flex-col gap-2.5">
      <div
        role="img"
        aria-label={`${label}: ${parts.map((p) => `${p.text} ${p.shown}`).join(", ")}`}
        className="flex h-4 gap-0.5"
      >
        {parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <span
              key={p.key}
              className={cn("h-full first:rounded-s-sm last:rounded-e-sm", p.color)}
              style={{ width: `${(p.value / total) * 100}%` }}
            />
          ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px]">
        {parts.map((p) => (
          <span key={p.key} className="inline-flex items-center gap-1.5 [&_svg]:size-3.5">
            {p.icon}
            {p.text}
            <span className="font-medium tabular-nums">{p.shown}</span>
          </span>
        ))}
        {after && <span className="ms-auto inline-flex items-center gap-2">{after}</span>}
      </div>
    </div>
  )
}
