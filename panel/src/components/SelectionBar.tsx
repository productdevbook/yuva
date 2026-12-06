import { Trans, useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"

import { IconButton } from "@/components/IconButton"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Selection } from "@/hooks/use-selection"

export function SelectionBar({ selection, children }: { selection: Selection; children: React.ReactNode }) {
  const { t } = useLingui()
  const n = selection.count
  useHotkeys({ Escape: selection.stop })
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="me-2 text-sm font-medium">
        <Trans>{n} selected</Trans>
      </span>
      {children}
      <IconButton label={t`Clear the selection`} size="icon" onClick={selection.stop}>
        <XIcon />
      </IconButton>
    </div>
  )
}
