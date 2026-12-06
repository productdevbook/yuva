import { useLingui } from "@lingui/react/macro"

import { Input } from "@/components/ui/input"
import { useDesigner } from "@/features/designs/designer/context"
import { RICH } from "@/features/designs/designer/look"
import { RichEditor } from "@/features/designs/designer/RichEditor"
import type { Block } from "@/features/designs/doc"
import { textOf } from "@/features/designs/versions"

export function TextField({ block, label }: { block: Block; label: string }) {
  const { t } = useLingui()
  const d = useDesigner()
  const value = textOf(block)
  if (block.type === "image" || block.type === "button")
    return (
      <Input
        aria-label={label}
        maxLength={block.type === "image" ? 300 : 80}
        value={value}
        readOnly={d.readOnly}
        onChange={(e) => d.setText(block.id, e.target.value)}
      />
    )
  return (
    <div
      className={`rounded-lg border border-input px-2.5 py-2 text-sm focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 ${RICH}`}
    >
      <RichEditor
        mode={block.type === "heading" ? "inline" : "rich"}
        owner={block.id}
        value={value}
        onChange={(v) => d.setText(block.id, v)}
        placeholder={d.locale ? t`Write the translation` : t`Write something`}
        label={label}
        readOnly={d.readOnly}
        keepMarks={!!d.locale}
      />
    </div>
  )
}
