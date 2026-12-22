import { useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"

import { Choices } from "@/components/Choices"
import { IconButton } from "@/components/IconButton"
import { PickSelect } from "@/components/PickSelect"
import { FieldError } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { AI_STATES, useAiStateText } from "@/features/settings/ai/reasons"
import { ManyField } from "@/features/settings/inputs"
import { blankCondition, type CondDraft } from "@/features/settings/rules/draft"
import { MAIL_FIELDS, OPERATORS, operatorShape, useAutomationText } from "@/features/settings/rules/text"
import type { AutomationConditionField, AutomationConditionOperator, ChannelKind } from "@/lib/api"
import { useFeedbackCategories } from "@/lib/categories"
import { PRIORITIES, STATUSES, useEnumText } from "@/lib/enums"
import { useCustomFields, useLabels, useTeams } from "@/lib/workspace"

type Options = (readonly [value: string, label: string])[]

const CHANNELS: ChannelKind[] = ["chat", "email", "app", "api"]

function useOptions(field: AutomationConditionField): Options {
  const enums = useEnumText()
  const text = useAutomationText()
  const aiText = useAiStateText()
  const labels = useLabels().data ?? []
  const teams = useTeams().data ?? []
  const categories = useFeedbackCategories().list
  const options: Partial<Record<AutomationConditionField, Options>> = {
    channel_kind: CHANNELS.map((c) => [c, enums.channel[c]]),
    kind: [
      ["conversation", text.kind.conversation],
      ["feedback", text.kind.feedback],
    ],
    feedback_category: categories.map((c) => [c.key, c.name]),
    priority: PRIORITIES.map((p) => [p, enums.priority[p]]),
    status: STATUSES.map((s) => [s, enums.status[s]]),
    ai_state: AI_STATES.map((s) => [s, aiText[s]]),
    label: labels.map((l) => [l.id, l.name]),
    team: teams.map((x) => [x.id, x.name]),
  }
  return options[field] ?? []
}

export function ConditionRow({
  c,
  fields,
  error,
  onChange,
  onRemove,
}: {
  c: CondDraft
  fields: AutomationConditionField[]
  error?: string
  onChange: (next: CondDraft) => void
  onRemove: () => void
}) {
  const { t } = useLingui()
  const text = useAutomationText()
  const options = useOptions(c.field)
  const custom = useCustomFields("conversation").data ?? []
  const shape = operatorShape(c.operator)
  const names: [string, string][] = custom.map((f) => [f.key, f.name])
  if (c.key && !custom.some((f) => f.key === c.key)) names.push([c.key, c.key])
  const pair: Partial<Record<AutomationConditionField, Options>> = {
    has_attachment: Object.entries(text.attachment),
    business_hours: Object.entries(text.inside),
  }
  const two = pair[c.field]
  const errorId = `condition-${c.id}-error`
  const placeholder =
    c.field === "contact_email" && c.operator === "equals"
      ? t`jane@example.com or example.com`
      : c.field === "contact_email" || MAIL_FIELDS.includes(c.field)
        ? t`At least 3 characters`
        : t`Text`
  return (
    <li className="flex flex-col gap-2 border-b pb-3">
      <div className="flex items-center gap-2">
        <PickSelect
          label={t`Condition`}
          value={c.field}
          options={fields.map((f) => [f, text.field[f]])}
          onChange={(f) => onChange({ ...blankCondition(f as AutomationConditionField), id: c.id })}
        />
        {OPERATORS[c.field].length > 1 && (
          <PickSelect
            label={t`Operator`}
            value={c.operator}
            options={OPERATORS[c.field].map((o) => [o, text.operator[o]])}
            onChange={(o) => onChange({ ...c, operator: o as AutomationConditionOperator })}
          />
        )}
        <IconButton type="button" label={t`Remove condition`} onClick={onRemove}>
          <XIcon />
        </IconButton>
      </div>
      {c.field === "custom_field" && (
        <PickSelect
          label={t`Custom field`}
          placeholder={t`Pick a field`}
          value={c.key}
          options={names}
          onChange={(key) => onChange({ ...c, key })}
        />
      )}
      {c.field === "contact_attribute" && (
        <Input
          aria-label={t`Attribute name`}
          placeholder={t`Attribute name`}
          maxLength={100}
          value={c.key}
          onChange={(e) => onChange({ ...c, key: e.target.value })}
        />
      )}
      {two ? (
        <Choices
          size="sm"
          label={text.field[c.field]}
          value={c.value}
          options={two}
          onChange={(value) => onChange({ ...c, value })}
        />
      ) : shape === "values" ? (
        <ManyField
          id={`condition-${c.id}`}
          label={<span className="sr-only">{text.field[c.field]}</span>}
          hint={options.length === 0 && t`Nothing to pick from yet.`}
          value={c.values}
          options={options}
          onChange={(values) => onChange({ ...c, values })}
        />
      ) : (
        shape === "value" && (
          <Input
            aria-label={t`Text`}
            placeholder={placeholder}
            maxLength={500}
            aria-invalid={!!error || undefined}
            aria-describedby={error ? errorId : undefined}
            value={c.value}
            onChange={(e) => onChange({ ...c, value: e.target.value })}
          />
        )
      )}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </li>
  )
}
