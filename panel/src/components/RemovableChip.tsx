import { XIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export function RemovableChip({
  label,
  failed,
  onRemove,
  children,
}: {
  label: string
  failed?: boolean
  onRemove: () => void
  children: React.ReactNode
}) {
  return (
    <span className={cn("y-chip max-w-full", failed && "bg-(--baz) text-(--ba)")}>
      <span className="y-el">{children}</span>
      <button type="button" aria-label={label} onClick={onRemove}>
        <XIcon aria-hidden className="y-i" size={14} />
      </button>
    </span>
  )
}
