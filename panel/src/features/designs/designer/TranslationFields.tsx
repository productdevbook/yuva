import { Trans, useLingui } from "@lingui/react/macro"

import { Field, FieldDescription, FieldTitle } from "@/components/ui/field"
import { useDesigner } from "@/features/designs/designer/context"
import { RICH } from "@/features/designs/designer/look"
import { TextField } from "@/features/designs/designer/TextField"
import { RichEditor } from "@/features/designs/designer/RichEditor"
import { findBlock, type Block } from "@/features/designs/doc"
import { hasText, textOf } from "@/features/designs/versions"
import { useLanguageName } from "@/lib/format"

export function TranslationFields({ block }: { block: Block }) {
  const { t } = useLingui()
  const d = useDesigner()
  const name = useLanguageName()
  const language = name(d.original.locale ?? "")
  const base = findBlock(d.original, block.id)
  if (!base || !hasText(base.type) || (base.type === "image" && base.decorative))
    return (
      <p className="px-4 text-sm text-muted-foreground">
        <Trans>This block has no text to translate.</Trans>
      </p>
    )
  const source = textOf(base)
  const rich = base.type === "text" || base.type === "footer" || base.type === "heading"
  return (
    <div className="flex flex-col gap-5 px-4 pb-6">
      <Field>
        <FieldTitle>
          <Trans>Original ({language})</Trans>
        </FieldTitle>
        <div className={`text-sm text-muted-foreground ${RICH}`}>
          {rich ? (
            <RichEditor
              key={source}
              mode={base.type === "heading" ? "inline" : "rich"}
              owner={`original:${block.id}`}
              value={source}
              label={t`Original (${language})`}
              readOnly
            />
          ) : (
            source
          )}
        </div>
      </Field>
      <Field>
        <FieldTitle>{name(d.locale ?? "")}</FieldTitle>
        <TextField block={block} label={name(d.locale ?? "")} />
        {d.missing.has(block.id) && (
          <FieldDescription>
            <Trans>Not translated: the original shows until you write this one.</Trans>
          </FieldDescription>
        )}
      </Field>
    </div>
  )
}
