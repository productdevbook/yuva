import { XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

export function RemovableChip({
  label,
  onRemove,
  children,
}: {
  label: string
  onRemove: () => void
  children: React.ReactNode
}) {
  return (
    <Button type="button" variant="secondary" size="xs" className="max-w-full" aria-label={label} onClick={onRemove}>
      <span className="truncate">{children}</span>
      <XIcon data-icon="inline-end" />
    </Button>
  )
}
