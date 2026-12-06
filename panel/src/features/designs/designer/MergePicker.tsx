import { Trans, useLingui } from "@lingui/react/macro"
import { BracesIcon } from "lucide-react"
import { useState } from "react"

import { PickSelect } from "@/components/PickSelect"
import { PopoverButton } from "@/components/PopoverButton"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { FallbackField } from "@/features/designs/designer/FallbackField"
import { ATTRIBUTE_PREFIX, knownField, MERGE_FIELDS } from "@/features/designs/rich"
import { useMergeFieldNames } from "@/features/designs/text"

export function MergePicker({
  disabled,
  onPick,
}: {
  disabled: boolean
  onPick: (field: string, fallback: string | null) => void
}) {
  const { t } = useLingui()
  const names = useMergeFieldNames()
  const [open, setOpen] = useState(false)
  const [field, setField] = useState<string>(MERGE_FIELDS[0])
  const [attribute, setAttribute] = useState("")
  const [fallback, setFallback] = useState("")
  const custom = field === ATTRIBUTE_PREFIX
  const chosen = custom ? `${ATTRIBUTE_PREFIX}${attribute.trim()}` : field
  const known = knownField(chosen)
  return (
    <PopoverButton
      open={open}
      onOpenChange={setOpen}
      align="start"
      className="w-80"
      button={
        <Button variant="ghost" size="sm" disabled={disabled} onMouseDown={(e) => e.preventDefault()}>
          <BracesIcon data-icon="inline-start" />
          <Trans>Merge field</Trans>
        </Button>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          onPick(chosen, fallback || null)
          setOpen(false)
          setFallback("")
        }}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="merge-field">
              <Trans>Merge field</Trans>
            </FieldLabel>
            <PickSelect
              id="merge-field"
              value={field}
              options={[
                ...MERGE_FIELDS.map((f): [string, string] => [f, names[f]]),
                [ATTRIBUTE_PREFIX, t`Contact attribute`],
              ]}
              onChange={setField}
            />
          </Field>
          {custom && (
            <Field data-invalid={(attribute !== "" && !known) || undefined}>
              <FieldLabel htmlFor="merge-attribute">
                <Trans>Attribute key</Trans>
              </FieldLabel>
              <Input
                id="merge-attribute"
                value={attribute}
                placeholder="plan"
                aria-invalid={(attribute !== "" && !known) || undefined}
                onChange={(e) => setAttribute(e.target.value)}
              />
            </Field>
          )}
          <FallbackField value={fallback} onChange={setFallback} />
        </FieldGroup>
        <Button type="submit" size="sm" className="self-start" disabled={!known}>
          <Trans>Insert</Trans>
        </Button>
      </form>
    </PopoverButton>
  )
}
