import { Trans, useLingui } from "@lingui/react/macro"

import { PickSelect } from "@/components/PickSelect"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { useStatusComponents } from "@/features/status/queries"
import { COMPONENT_STATES, useStatusText } from "@/features/status/text"
import type { StatusComponentStateValue } from "@/lib/api"

export type Touched = Record<string, StatusComponentStateValue>

export function TouchedComponents({
  pageId,
  value,
  fallback,
  onChange,
}: {
  pageId: string
  value: Touched
  fallback: StatusComponentStateValue
  onChange: (next: Touched) => void
}) {
  const { t } = useLingui()
  const text = useStatusText()
  const components = useStatusComponents(pageId).data ?? []
  if (components.length === 0) return null
  return (
    <FieldSet>
      <FieldLegend variant="label">
        <Trans>What does not work?</Trans>
      </FieldLegend>
      <FieldGroup className="gap-2">
        {components.map(({ id, name }) => (
          <Field key={id} orientation="horizontal" className="min-h-8">
            <Checkbox
              id={`touched-${id}`}
              checked={id in value}
              onCheckedChange={(on) =>
                onChange(
                  on
                    ? { ...value, [id]: fallback }
                    : Object.fromEntries(Object.entries(value).filter(([other]) => other !== id))
                )
              }
            />
            <FieldLabel htmlFor={`touched-${id}`}>{name}</FieldLabel>
            {id in value && (
              <div className="w-44 shrink-0">
                <PickSelect
                  label={t`State of ${name} while it is open`}
                  value={value[id]}
                  options={COMPONENT_STATES.filter((s) => s !== "operational").map((s) => [s, text.component[s]])}
                  onChange={(s) => onChange({ ...value, [id]: s as StatusComponentStateValue })}
                />
              </div>
            )}
          </Field>
        ))}
      </FieldGroup>
    </FieldSet>
  )
}
