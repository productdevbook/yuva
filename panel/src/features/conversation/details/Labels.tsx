import { Trans, useLingui } from "@lingui/react/macro"

import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import type { Open } from "@/features/conversation/open"
import { useLabels } from "@/lib/workspace"

export function Labels({ onOpen }: { onOpen: (open: Open) => void }) {
  const { t } = useLingui()
  const { c, editable } = useCurrent()
  const labels = (useLabels().data ?? []).filter((l) => c.labels.includes(l.id))
  return (
    <Section
      title={<Trans>Labels</Trans>}
      edit={editable ? { label: t`Labels`, onClick: () => onOpen("labels") } : undefined}
    >
      {labels.length === 0 ? (
        <span className="text-muted-foreground">
          <Trans>None yet</Trans>
        </span>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {labels.map((l) => (
            <span
              key={l.id}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 text-xs leading-6 font-medium"
            >
              <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: l.color }} />
              <span className="truncate">{l.name}</span>
            </span>
          ))}
        </div>
      )}
    </Section>
  )
}
