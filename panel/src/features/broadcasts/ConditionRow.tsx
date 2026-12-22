import { useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"
import { useState } from "react"

import { IconButton } from "@/components/IconButton"
import { PickSelect } from "@/components/PickSelect"
import { Input } from "@/components/ui/input"
import {
  ATTRIBUTE,
  conditionValid,
  OPS,
  splitValues,
  useOpNames,
  valueFor,
  valueKind,
} from "@/features/broadcasts/audience"
import { DayInput } from "@/features/broadcasts/DayInput"
import { IncompleteNote } from "@/features/broadcasts/Incomplete"
import type { BroadcastCondition, BroadcastConditionOp } from "@/lib/api"

export function ConditionRow({
  c,
  index,
  disabled,
  onChange,
  onRemove,
}: {
  c: BroadcastCondition
  index: number
  disabled?: boolean
  onChange: (c: BroadcastCondition) => void
  onRemove?: () => void
}) {
  const { t } = useLingui()
  const ops = useOpNames()
  const [raw, setRaw] = useState((c.values ?? []).join(", "))
  const n = index + 1
  const kind = valueKind(c.op)
  const incomplete = !disabled && !conditionValid(c)
  const setOp = (op: BroadcastConditionOp) => {
    const { attribute } = c
    if (op === "in") onChange({ attribute, op, values: raw ? splitValues(raw) : c.value ? [c.value] : [] })
    else if (op === "exists" || op === "not_exists") onChange({ attribute, op })
    else onChange({ attribute, op, value: valueFor(op, c.op, c.value ?? c.values?.[0] ?? "") })
  }
  return (
    <div className="flex items-start gap-2" data-incomplete={incomplete || undefined}>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="grid gap-2 sm:grid-cols-3">
          <Input
            value={c.attribute}
            disabled={disabled}
            dir="ltr"
            maxLength={64}
            placeholder={t`attribute, e.g. plan`}
            aria-label={t`Attribute of condition ${n}`}
            aria-invalid={(c.attribute !== "" && !ATTRIBUTE.test(c.attribute)) || undefined}
            onChange={(e) => onChange({ ...c, attribute: e.target.value.trim() })}
          />
          <PickSelect
            label={t`Comparison of condition ${n}`}
            value={c.op}
            disabled={disabled}
            options={OPS.map((op) => [op, ops[op]])}
            onChange={(op) => setOp(op as BroadcastConditionOp)}
          />
          {c.op === "in" ? (
            <Input
              value={raw}
              disabled={disabled}
              placeholder={t`pro, team`}
              aria-label={t`Values of condition ${n}, separated by commas`}
              onChange={(e) => {
                setRaw(e.target.value)
                onChange({ ...c, values: splitValues(e.target.value) })
              }}
            />
          ) : kind !== "text" ? (
            <DayInput
              kind={kind}
              value={c.value ?? ""}
              disabled={disabled}
              label={t`Value of condition ${n}`}
              onChange={(value) => onChange({ ...c, value })}
            />
          ) : (
            c.op !== "exists" &&
            c.op !== "not_exists" && (
              <Input
                value={c.value ?? ""}
                disabled={disabled}
                maxLength={500}
                placeholder={t`value`}
                aria-label={t`Value of condition ${n}`}
                onChange={(e) => onChange({ ...c, value: e.target.value })}
              />
            )
          )}
        </div>
        {incomplete && <IncompleteNote />}
      </div>
      {onRemove && !disabled && (
        <IconButton label={t`Remove condition ${n}`} size="icon" onClick={onRemove}>
          <XIcon />
        </IconButton>
      )}
    </div>
  )
}
