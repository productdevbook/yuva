import { Trans, useLingui } from "@lingui/react/macro"
import { PaperclipIcon } from "lucide-react"

import { RemovableChip } from "@/components/RemovableChip"
import type { SavedFile } from "@/lib/api"

export function SavedFileChips({
  files,
  gone,
  onRemove,
}: {
  files: SavedFile[]
  gone?: string
  onRemove: (id: string) => void
}) {
  const { t } = useLingui()
  return files.map(({ id, filename: name }) => (
    <RemovableChip key={id} failed={id === gone} label={t`Remove ${name}`} onRemove={() => onRemove(id)}>
      <PaperclipIcon aria-hidden className="me-1 inline size-3" />
      {id === gone ? <Trans>{name} · no longer exists</Trans> : name}
    </RemovableChip>
  ))
}
