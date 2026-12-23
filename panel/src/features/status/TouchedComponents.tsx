import { Trans, useLingui } from "@lingui/react/macro"

import { ChipPick } from "@/components/ChipPick"
import { PickSelect } from "@/components/PickSelect"
import { Field, FieldTitle } from "@/components/ui/field"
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
  const picked = components.filter((c) => c.id in value)
  return (
    <Field>
      <FieldTitle>
        <Trans>Affected components</Trans>
      </FieldTitle>
      <ChipPick
        label={t`Affected components`}
        value={Object.keys(value)}
        options={components.map((c) => [c.id, c.name] as const)}
        onChange={(id) =>
          onChange(
            id in value
              ? Object.fromEntries(Object.entries(value).filter(([other]) => other !== id))
              : { ...value, [id]: fallback }
          )
        }
      />
      {picked.length > 0 && (
        <div className="flex flex-col divide-y rounded-lg border">
          {picked.map(({ id, name }) => (
            <div key={id} className="flex min-h-11 items-center gap-3 ps-3 pe-1.5">
              <span dir="auto" className="min-w-0 flex-1 truncate text-sm">
                {name}
              </span>
              <div className="w-44 shrink-0">
                <PickSelect
                  label={t`State of ${name} while it is open`}
                  value={value[id]}
                  options={COMPONENT_STATES.filter((s) => s !== "operational").map((s) => [s, text.component[s]])}
                  onChange={(s) => onChange({ ...value, [id]: s as StatusComponentStateValue })}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </Field>
  )
}
