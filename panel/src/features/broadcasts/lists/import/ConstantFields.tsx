import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon, XIcon } from "lucide-react"

import { IconButton } from "@/components/IconButton"
import { Button } from "@/components/ui/button"
import { FieldError } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { MAX_CONSTANTS } from "@/features/broadcasts/lists/import/constants"
import { ATTRIBUTE_KEY, type Mapping } from "@/features/broadcasts/lists/import/mapping"
import type { ListImportConstant } from "@/lib/api"

export function ConstantFields({
  value,
  columns,
  onChange,
  problem,
}: {
  value: ListImportConstant[]
  columns: Mapping[]
  onChange: (next: ListImportConstant[]) => void
  problem?: string | null
}) {
  const { t } = useLingui()
  const mapped = new Set(columns.filter((m) => m.field === "attribute").map((m) => m.attribute))
  const set = (i: number, patch: Partial<ListImportConstant>) =>
    onChange(value.map((c, j) => (j === i ? { ...c, ...patch } : c)))
  return (
    <div className="flex max-w-160 flex-col gap-3">
      {value.map((c, i) => {
        const keyBad = c.attribute !== "" && !ATTRIBUTE_KEY.test(c.attribute)
        const taken = mapped.has(c.attribute) || value.some((o, j) => j < i && o.attribute === c.attribute)
        return (
          <div key={i} className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <Input
                dir="ltr"
                value={c.attribute}
                maxLength={64}
                placeholder={t`Attribute key, such as event`}
                aria-label={t`Attribute key`}
                aria-invalid={keyBad || taken || undefined}
                onChange={(e) => set(i, { attribute: e.target.value })}
              />
              <Input
                dir="auto"
                value={c.value}
                maxLength={200}
                placeholder={t`Value`}
                aria-label={t`Value`}
                onChange={(e) => set(i, { value: e.target.value })}
              />
              <IconButton
                size="icon-xs"
                label={t`Remove this value`}
                onClick={() => onChange(value.filter((_, j) => j !== i))}
              >
                <XIcon />
              </IconButton>
            </div>
            {taken && (
              <FieldError>
                <Trans>Each attribute can be used once, and not on a column too.</Trans>
              </FieldError>
            )}
          </div>
        )
      })}
      {problem && <FieldError>{problem}</FieldError>}
      {value.length < MAX_CONSTANTS && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => onChange([...value, { attribute: "", value: "" }])}
        >
          <PlusIcon data-icon="inline-start" />
          <Trans>Add a value</Trans>
        </Button>
      )}
    </div>
  )
}
