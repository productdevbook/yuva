import { Trans } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"
import { useCurrent } from "@/features/conversation/current"
import type { Open } from "@/features/conversation/open"
import { useLabels } from "@/lib/workspace"

export function Labels({ onOpen }: { onOpen: (open: Open) => void }) {
  const { c, editable } = useCurrent()
  const labels = (useLabels().data ?? []).filter((l) => c.labels.includes(l.id))
  if (!editable && labels.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2">
      {labels.map((l) => (
        <span
          key={l.id}
          className="inline-flex h-6 max-w-full items-center gap-1.5 rounded-md bg-muted px-2 text-xs font-medium"
        >
          <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: l.color }} />
          <span className="truncate">{l.name}</span>
        </span>
      ))}
      {editable && (
        <Button variant="outline" size="xs" onClick={() => onOpen("labels")}>
          <Trans>Add label</Trans>
        </Button>
      )}
    </div>
  )
}
