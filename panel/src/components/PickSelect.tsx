import { ChevronDownIcon } from "lucide-react"
import { Suspense, useState } from "react"

import { lazy } from "@/lib/lazy"
import { cn } from "@/lib/utils"

const OpenPickSelect = lazy(() => import("@/components/OpenPickSelect").then((m) => ({ default: m.OpenPickSelect })))

export type PickSelectProps = {
  id?: string
  label?: string
  value: string
  options: [value: string, label: string][]
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
}

export function PickSelect(props: PickSelectProps) {
  const { id, label, value, options, placeholder, disabled } = props
  const [used, setUsed] = useState(false)
  const shown = options.find(([v]) => v === value)?.[1]
  const closed = (
    <button
      type="button"
      id={id}
      role="combobox"
      aria-label={label}
      aria-haspopup="listbox"
      aria-expanded={false}
      disabled={disabled}
      onClick={() => setUsed(true)}
      onKeyDown={(e) => {
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return
        e.preventDefault()
        setUsed(true)
      }}
      className={cn(
        "flex h-8 w-full min-w-0 items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent py-2 pr-2 pl-2.5 text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30 dark:hover:bg-input/50",
        shown === undefined && "text-muted-foreground"
      )}
    >
      <span className="truncate">{shown ?? placeholder}</span>
      <ChevronDownIcon className="pointer-events-none size-4 shrink-0 text-muted-foreground" />
    </button>
  )
  return used ? <Suspense fallback={closed}>{<OpenPickSelect {...props} />}</Suspense> : closed
}
