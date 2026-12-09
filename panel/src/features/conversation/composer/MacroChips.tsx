import { useLingui } from "@lingui/react/macro"

import { RemovableChip } from "@/components/RemovableChip"
import { macroSteps, type MacroPick } from "@/features/conversation/macros"
import { useEnumText } from "@/lib/enums"
import { memberName, useLabels, useMemberMap } from "@/lib/workspace"

function useDuration() {
  const { i18n } = useLingui()
  return (minutes: number) => {
    const [unit, n] =
      minutes % 1440 === 0
        ? (["day", minutes / 1440] as const)
        : minutes % 60 === 0
          ? (["hour", minutes / 60] as const)
          : (["minute", minutes] as const)
    return new Intl.NumberFormat(i18n.locale, { style: "unit", unit, unitDisplay: "long" }).format(n)
  }
}

export function useStepText() {
  const { t } = useLingui()
  const text = useEnumText()
  const labels = useLabels().data ?? []
  const members = useMemberMap()
  const duration = useDuration()
  return (pick: MacroPick, step: ReturnType<typeof macroSteps>[number]) => {
    const a = pick.macro.actions
    const labelName = labels.find((l) => l.id === step.id)?.name ?? "?"
    switch (step.kind) {
      case "add":
        return t`Add label ${labelName}`
      case "remove":
        return t`Remove label ${labelName}`
      case "assignee": {
        if (!step.id) return t`Unassign`
        const m = members.get(step.id)
        const name = m ? memberName(m) : "?"
        return t`Assign to ${name}`
      }
      case "status": {
        if (a.snooze_minutes !== undefined) {
          const time = duration(a.snooze_minutes)
          return t`Snooze for ${time}`
        }
        const status = text.statusOf(a.status ?? "open")
        return t`Status: ${status}`
      }
      case "priority": {
        const priority = text.priority[a.priority ?? "normal"]
        return t`Priority: ${priority}`
      }
    }
  }
}

export function MacroChips({ pick, onChange }: { pick: MacroPick; onChange: (pick: MacroPick | undefined) => void }) {
  const { t } = useLingui()
  const stepText = useStepText()
  const steps = macroSteps(pick.macro).filter((s) => !pick.dropped.includes(s.key))
  const { name } = pick.macro
  return (
    <>
      <RemovableChip label={t`Remove ${name}`} onRemove={() => onChange(undefined)}>
        {name}
      </RemovableChip>
      {steps.map((s) => {
        const step = stepText(pick, s)
        return (
          <RemovableChip
            key={s.key}
            label={t`Remove ${step}`}
            onRemove={() => onChange(steps.length === 1 ? undefined : { ...pick, dropped: [...pick.dropped, s.key] })}
          >
            {step}
          </RemovableChip>
        )
      })}
    </>
  )
}
