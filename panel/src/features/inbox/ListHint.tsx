import { Trans } from "@lingui/react/macro"

import { Kbd } from "@/components/ui/kbd"
import { SHORTCUTS } from "@/lib/shortcuts"

export function ListHint({ selecting, waiting }: { selecting: boolean; waiting: boolean }) {
  const next = <Kbd>{SHORTCUTS.next}</Kbd>
  const previous = <Kbd>{SHORTCUTS.previous}</Kbd>
  const enter = <Kbd>Enter</Kbd>
  const select = <Kbd>{SHORTCUTS.select}</Kbd>
  const shift = <Kbd>Shift</Kbd>
  const escape = <Kbd>Esc</Kbd>
  return (
    <p className="text-center text-[13px] text-muted-foreground max-md:hidden">
      {selecting ? (
        <Trans>
          {select} selects, {shift} and a click select a range, {escape} clears the selection. A bulk change applies to
          at most 100 conversations at once.
        </Trans>
      ) : waiting ? (
        <Trans>
          Who has waited longest is on top; conversations the team answered last are at the bottom. {next} {previous} to
          move, {enter} to open.
        </Trans>
      ) : (
        <Trans>
          {next} {previous} to move, {enter} to open, {select} to select.
        </Trans>
      )}
    </p>
  )
}
