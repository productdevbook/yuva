import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"

import { LanguagePicker } from "@/components/LanguagePicker"
import { RemovableChip } from "@/components/RemovableChip"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { MAX_CONDITIONS } from "@/features/broadcasts/audience"
import { ConditionRow } from "@/features/broadcasts/ConditionRow"
import { ListChecks } from "@/features/broadcasts/ListChecks"
import type { BroadcastAudience } from "@/lib/api"
import { useLanguageName } from "@/lib/format"

const MAX_LANGUAGES = 20

export function AudienceFields({
  inboxId,
  value,
  onChange,
  disabled,
  listsLocked = disabled,
  hideLists = false,
}: {
  inboxId: string
  value: BroadcastAudience
  onChange: (a: BroadcastAudience) => void
  disabled?: boolean
  listsLocked?: boolean
  hideLists?: boolean
}) {
  const { t } = useLingui()
  const language = useLanguageName()
  const { conditions, locales } = value
  return (
    <>
      {!hideLists && (
        <ListChecks
          inboxId={inboxId}
          value={value.list_ids}
          disabled={listsLocked}
          hint={<Trans>Someone on several lists gets one mail, under the first list they are on in this order.</Trans>}
          onChange={(list_ids) => onChange({ ...value, list_ids })}
        />
      )}
      <FieldSet>
        <FieldLegend variant="label">
          <Trans>Conditions</Trans>
        </FieldLegend>
        <FieldDescription>
          {conditions.length > 0 ? (
            <Trans>
              A contact must match every condition. Without the attribute, only “is not” and “is not set” match.
            </Trans>
          ) : hideLists ? (
            <Trans>Everyone who signs in. Conditions keep only contacts whose attributes match, all of them.</Trans>
          ) : (
            <Trans>Everyone on the lists. Conditions keep only contacts whose attributes match, all of them.</Trans>
          )}
        </FieldDescription>
        {conditions.map((c, i) => (
          <ConditionRow
            key={`${conditions.length}-${i}`}
            c={c}
            index={i}
            disabled={disabled}
            onChange={(next) => onChange({ ...value, conditions: conditions.map((x, j) => (j === i ? next : x)) })}
            onRemove={() => onChange({ ...value, conditions: conditions.filter((_, j) => j !== i) })}
          />
        ))}
        {!disabled && conditions.length < MAX_CONDITIONS && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => onChange({ ...value, conditions: [...conditions, { attribute: "", op: "eq", value: "" }] })}
          >
            <PlusIcon data-icon="inline-start" />
            <Trans>Add a condition</Trans>
          </Button>
        )}
      </FieldSet>
      <Field>
        <FieldLabel htmlFor="audience-language">
          <Trans>Languages</Trans>
        </FieldLabel>
        {locales.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {locales.map((tag) => {
              const name = language(tag)
              return disabled ? (
                <span key={tag}>{name}</span>
              ) : (
                <RemovableChip
                  key={tag}
                  label={t`Remove ${name}`}
                  onRemove={() => onChange({ ...value, locales: locales.filter((x) => x !== tag) })}
                >
                  {name}
                </RemovableChip>
              )
            })}
          </div>
        )}
        {!disabled && locales.length < MAX_LANGUAGES && (
          <LanguagePicker
            key={locales.length}
            id="audience-language"
            label={t`Language to keep`}
            value=""
            exclude={locales}
            onChange={(tag) => tag && onChange({ ...value, locales: [...locales, tag] })}
          />
        )}
        <FieldDescription>
          {locales.length === 0 ? (
            <Trans>
              Every language. Add one to keep only contacts who use it; Turkish also keeps Turkish (Türkiye).
            </Trans>
          ) : (
            <Trans>Only contacts whose language is one of these.</Trans>
          )}
        </FieldDescription>
      </Field>
    </>
  )
}
