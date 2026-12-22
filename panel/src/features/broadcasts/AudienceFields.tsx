import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { Suspense, useState } from "react"

import { LanguagePicker } from "@/components/LanguagePicker"
import { RemovableChip } from "@/components/RemovableChip"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import {
  audienceComplete,
  blankRule,
  MAX_CONDITIONS,
  MAX_RULES,
  ruleValid,
  useGoneTagRules,
} from "@/features/broadcasts/audience"
import { ConditionRow } from "@/features/broadcasts/ConditionRow"
import { ListChecks } from "@/features/broadcasts/ListChecks"
import { useLists } from "@/features/broadcasts/listQueries"
import { RuleRow } from "@/features/broadcasts/RuleRow"
import type { BroadcastAudience, BroadcastAudienceRule } from "@/lib/api"
import { useLanguageName } from "@/lib/format"
import { lazy } from "@/lib/lazy"

const SavedAudiencesDialog = lazy(() =>
  import("@/features/broadcasts/SavedAudiences").then((m) => ({ default: m.SavedAudiencesDialog }))
)
const SaveAudienceDialog = lazy(() =>
  import("@/features/broadcasts/SavedAudiences").then((m) => ({ default: m.SaveAudienceDialog }))
)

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
  const { conditions, locales, rules } = value
  const goneTags = useGoneTagRules(rules.some((r) => r.type === "tag"))(rules).length > 0
  const [dialog, setDialog] = useState<"use" | "save" | null>(null)
  const [copies, setCopies] = useState(0)
  const lists = useLists(inboxId, false)
  const known = lists.data && !lists.hasNextPage && new Set(lists.data.pages.flatMap((p) => p.items).map((l) => l.id))
  const use = (a: BroadcastAudience) => {
    setCopies(copies + 1)
    onChange({
      ...a,
      list_ids: hideLists ? [] : listsLocked ? value.list_ids : a.list_ids.filter((id) => !known || known.has(id)),
    })
  }
  const close = () => setDialog(null)
  const empty = value.list_ids.length + conditions.length + rules.length + locales.length === 0
  const setRules = (next: BroadcastAudienceRule[]) => onChange({ ...value, rules: next })
  return (
    <>
      {!disabled && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setDialog("use")}>
            <Trans>Use a saved audience</Trans>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={empty || goneTags || !audienceComplete(value)}
            onClick={() => setDialog("save")}
          >
            <Trans>Save this audience</Trans>
          </Button>
        </div>
      )}
      <Suspense fallback={null}>
        {dialog === "use" && <SavedAudiencesDialog inboxId={inboxId} noLists={hideLists} onUse={use} onClose={close} />}
        {dialog === "save" && <SaveAudienceDialog inboxId={inboxId} audience={value} onClose={close} />}
      </Suspense>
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
            key={`${copies}-${conditions.length}-${i}`}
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
      <FieldSet>
        <FieldLegend variant="label">
          <Trans>Activity rules</Trans>
        </FieldLegend>
        <FieldDescription>
          <Trans>A contact must also match every rule here. Days are counted in the broadcast’s time zone.</Trans>
        </FieldDescription>
        {rules.map((r, i) => (
          <RuleRow
            key={`${copies}-${rules.length}-${i}`}
            id={ruleValid(r) ? `broadcast-rule-${rules.slice(0, i + 1).filter(ruleValid).length}` : undefined}
            r={r}
            index={i}
            inboxId={inboxId}
            disabled={disabled}
            onChange={(next) => setRules(rules.map((x, j) => (j === i ? next : x)))}
            onRemove={() => setRules(rules.filter((_, j) => j !== i))}
          />
        ))}
        {!disabled && rules.length < MAX_RULES && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => setRules([...rules, blankRule("first_seen")])}
          >
            <PlusIcon data-icon="inline-start" />
            <Trans>Add a rule</Trans>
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
