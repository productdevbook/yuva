import { Trans } from "@lingui/react/macro"

import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import type { Writing, Written } from "@/features/public/writing/useWriting"

export function SlugField<T extends Written>({ w }: { w: Writing<T> }) {
  return (
    <Field>
      <FieldLabel htmlFor="text-slug">
        <Trans>Address ending</Trans>
      </FieldLabel>
      <Input
        id="text-slug"
        value={w.fields.slug}
        maxLength={100}
        dir="ltr"
        readOnly={w.readOnly}
        spellCheck={false}
        autoCapitalize="none"
        onChange={(e) => w.set({ slug: e.target.value.toLowerCase() })}
      />
      <FieldDescription>
        <Trans>Made from the title when empty.</Trans>
      </FieldDescription>
    </Field>
  )
}
