import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon, XIcon } from "lucide-react"
import { useState } from "react"

import { Dot } from "@/components/common/Dot"
import { Button } from "@/components/ui/button"
import { useCurrent } from "@/features/conversation/current"
import { useLabels } from "@/lib/workspace"

export function Labels() {
  const { t } = useLingui()
  const { c, changes } = useCurrent()
  const labels = useLabels().data ?? []
  const [picking, setPicking] = useState(false)
  const chosen = labels.filter((l) => c.labels.includes(l.id))
  const rest = labels.filter((l) => !c.labels.includes(l.id))
  if (labels.length === 0)
    return (
      <p className="m-0 text-muted-foreground">
        <Trans>No labels yet. Add them in settings.</Trans>
      </p>
    )
  return (
    <div className="flex flex-wrap items-center gap-1" data-testid="panel-labels">
      {chosen.map((l) => {
        const labelName = l.name
        return (
          <Button
            key={l.id}
            variant="line"
            size="bar"
            onClick={() => changes.update({ labels: c.labels.filter((id) => id !== l.id) })}
            aria-label={t`Remove label ${labelName}`}
            data-testid="panel-label"
          >
            <Dot color={l.color} className="size-1.5" />
            {labelName}
            <XIcon className="text-muted-foreground" />
          </Button>
        )
      })}
      {rest.length > 0 && (
        <Button
          variant="plain"
          size="bar"
          aria-expanded={picking}
          onClick={() => setPicking((p) => !p)}
          data-testid="panel-label-add"
        >
          <PlusIcon />
          <Trans>Label</Trans>
        </Button>
      )}
      {picking &&
        rest.map((l) => (
          <Button
            key={l.id}
            variant="plain"
            size="bar"
            onClick={() => changes.update({ labels: [...c.labels, l.id] })}
            data-testid="panel-label-option"
          >
            <Dot color={l.color} className="size-1.5" />
            {l.name}
          </Button>
        ))}
    </div>
  )
}
