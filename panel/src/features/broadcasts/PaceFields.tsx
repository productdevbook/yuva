import { Trans, useLingui } from "@lingui/react/macro"

import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { paceGap, paceOf, paceValid, type PaceText } from "@/features/broadcasts/pace"
import { formatDuration } from "@/lib/format"

export function PaceFields({
  value,
  onChange,
  disabled,
  rate,
  windowed,
}: {
  value: PaceText
  onChange: (value: PaceText) => void
  disabled?: boolean
  rate?: number
  windowed?: boolean
}) {
  const { t, i18n } = useLingui()
  const gap = paceGap(paceOf(value))
  const every = gap > 0 ? formatDuration(gap, i18n.locale) : ""
  const fields = [
    ["per_hour", t`Per hour`],
    ["per_day", t`Per day`],
    ["per_month", t`Per month (30 days)`],
  ] as const
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        {fields.map(([key, label]) => {
          const bad = value[key] !== "" && !paceValid(value[key])
          return (
            <Field key={key} data-invalid={bad || undefined}>
              <FieldLabel htmlFor={`pace-${key}`}>{label}</FieldLabel>
              <Input
                id={`pace-${key}`}
                inputMode="numeric"
                dir="ltr"
                value={value[key]}
                disabled={disabled}
                placeholder={t`No limit`}
                aria-invalid={bad || undefined}
                onChange={(e) => onChange({ ...value, [key]: e.target.value.trim() })}
              />
              {bad ? (
                <FieldError>
                  <Trans>A whole number from 1 to 10,000,000</Trans>
                </FieldError>
              ) : (
                key === "per_day" &&
                windowed && (
                  <FieldDescription>
                    <Trans>per day, within the sending hours</Trans>
                  </FieldDescription>
                )
              )}
            </Field>
          )
        })}
      </div>
      <FieldDescription>
        {every && <Trans>One mail every {every}</Trans>}
        {every && ". "}
        {rate !== undefined && (
          <Trans>The channel’s {rate} mails a second and the workspace’s daily limit still apply.</Trans>
        )}
      </FieldDescription>
    </>
  )
}
