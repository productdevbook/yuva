import { Trans } from "@lingui/react/macro"

import { Field, FieldGroup, FieldTitle } from "@/components/ui/field"
import { useDesigner } from "@/features/designs/designer/context"
import { TextField } from "@/features/designs/designer/TextField"
import { TextTools } from "@/features/designs/designer/TextTools"
import { walk } from "@/features/designs/doc"
import { useBlockNames } from "@/features/designs/text"
import { hasText } from "@/features/designs/versions"

export function PhoneTexts() {
  const d = useDesigner()
  const names = useBlockNames()
  const blocks = walk(d.doc)
    .map((e) => e.block)
    .filter((b) => hasText(b.type) && !(b.type === "image" && b.decorative))
  return (
    <>
      <TextTools owner={d.selected} />
      <FieldGroup className="min-h-0 flex-1 overflow-y-auto p-4">
        {blocks.length === 0 && (
          <p className="text-sm text-muted-foreground">
            <Trans>This mail has no text yet.</Trans>
          </p>
        )}
        {blocks.map((b) => (
          <Field key={b.id} onFocus={() => d.select(b.id)}>
            <FieldTitle>{names[b.type]}</FieldTitle>
            <TextField key={d.locale} block={b} label={names[b.type]} />
          </Field>
        ))}
      </FieldGroup>
    </>
  )
}
