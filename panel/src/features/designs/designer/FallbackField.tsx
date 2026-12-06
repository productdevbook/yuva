import { Trans } from "@lingui/react/macro"

import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

export function FallbackField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field>
      <FieldLabel htmlFor="merge-fallback">
        <Trans>When it is empty, write</Trans>
      </FieldLabel>
      <Input
        id="merge-fallback"
        value={value}
        maxLength={100}
        onChange={(e) => onChange(e.target.value.replace(/"/g, ""))}
      />
      <FieldDescription>
        <Trans>A field without a fallback can leave a gap, like “Hi ,”.</Trans>
      </FieldDescription>
    </Field>
  )
}
