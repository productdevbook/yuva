import { Trans, useLingui } from "@lingui/react/macro"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

type Mode = "message" | "note"

export function ModeSwitch({ mode, onMode }: { mode: Mode; onMode: (mode: Mode) => void }) {
  const { t } = useLingui()
  return (
    <ToggleGroup
      aria-label={t`Message type`}
      size="sm"
      value={[mode]}
      onValueChange={([next]) => next && onMode(next as Mode)}
    >
      <ToggleGroupItem value="message">
        <Trans>Reply</Trans>
      </ToggleGroupItem>
      <ToggleGroupItem value="note">
        <Trans>Note</Trans>
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
