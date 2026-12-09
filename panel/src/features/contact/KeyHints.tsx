import { Kbd } from "@/components/ui/kbd"

export function KeyHints({ hints }: { hints: [string[], string][] }) {
  return (
    <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted-foreground pointer-coarse:hidden">
      {hints.map(([keys, label]) => (
        <span key={label} className="flex items-center gap-1">
          {keys.map((k) => (
            <Kbd key={k}>{k}</Kbd>
          ))}
          {label}
        </span>
      ))}
    </p>
  )
}
