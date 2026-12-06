import { Trans, useLingui } from "@lingui/react/macro"
import { ListFilterIcon } from "lucide-react"
import { useState } from "react"

import { DatesDialog } from "@/components/DatesDialog"
import { PickSelect } from "@/components/PickSelect"
import { PopoverButton } from "@/components/PopoverButton"
import { RemovableChip } from "@/components/RemovableChip"
import { ScopeChip } from "@/components/ScopeChip"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import {
  CHANNELS,
  GRANULARITIES,
  PRESETS,
  usePresetNames,
  type Preset,
  type ReportPeriod,
} from "@/features/reports/period"
import { useEnumText } from "@/lib/enums"
import { formatDate } from "@/lib/format"
import { memberName, useLabels, useMembers, useTeams } from "@/lib/workspace"

const ANY = "any"
const PICK = "pick"

export function ReportPeriodPicker({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const names = usePresetNames()
  const [picking, setPicking] = useState(false)
  const { preset, range } = period
  const day = (d: string) => formatDate(`${d}T12:00:00Z`, i18n.locale)
  return (
    <div className="w-44">
      <PickSelect
        label={t`Period`}
        value={preset}
        options={[
          ...PRESETS.filter((p) => p !== "custom").map((p): [string, string] => [p, names[p]]),
          ...(preset === "custom" ? [["custom", `${day(range.from)} – ${day(range.to)}`] as [string, string]] : []),
          [PICK, t`Custom range…`],
        ]}
        onChange={(v) => (v === PICK ? setPicking(true) : v !== "custom" && period.setPreset(v as Preset))}
      />
      {picking && (
        <DatesDialog
          title={<Trans>Show the days</Trans>}
          initial={range}
          max={period.today}
          longest={395}
          onPick={({ from, to }) => period.setDates(from, to)}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  )
}

function useFields() {
  const { t } = useLingui()
  const text = useEnumText()
  const labels = useLabels().data ?? []
  const teams = useTeams().data ?? []
  const members = useMembers().data ?? []
  const fields: { key: string; label: string; options: [string, string][] }[] = [
    { key: "channel", label: t`Channel`, options: CHANNELS.map((c) => [c, text.channel[c]]) },
    { key: "label", label: t`Label`, options: labels.map((x) => [x.id, x.name]) },
    { key: "team", label: t`Team`, options: teams.map((x) => [x.id, x.name]) },
    { key: "member", label: t`Member`, options: members.map((x) => [x.id, memberName(x)]) },
    {
      key: "origin",
      label: t`Origin`,
      options: [
        ["support", t`Support only`],
        ["outbound", t`Replies to mail we sent`],
      ],
    },
  ]
  return fields.filter((f) => f.options.length > 0)
}

export function ReportFilter({ period, split }: { period: ReportPeriod; split: boolean }) {
  const { t } = useLingui()
  const fields = useFields()
  const { get, set, query } = period
  const names = { day: t`Days`, week: t`Weeks`, month: t`Months` }
  return (
    <PopoverButton
      align="end"
      className="w-72"
      button={
        <Button variant="outline">
          <ListFilterIcon data-icon="inline-start" />
          <Trans>Filter</Trans>
        </Button>
      }
    >
      <FieldGroup>
        {split && (
          <Field>
            <FieldLabel htmlFor="report-by">
              <Trans>Split by</Trans>
            </FieldLabel>
            <PickSelect
              id="report-by"
              value={query.granularity}
              options={GRANULARITIES.map((g) => [g, names[g]])}
              onChange={(by) => set({ by })}
            />
          </Field>
        )}
        {fields.map((f) => (
          <Field key={f.key}>
            <FieldLabel htmlFor={`report-${f.key}`}>{f.label}</FieldLabel>
            <PickSelect
              id={`report-${f.key}`}
              value={get(f.key) || ANY}
              options={[[ANY, t`All`], ...f.options]}
              onChange={(v) => set({ [f.key]: v === ANY ? "" : v })}
            />
          </Field>
        ))}
      </FieldGroup>
    </PopoverButton>
  )
}

export function ReportChips({ period: { get, set } }: { period: ReportPeriod }) {
  const { t } = useLingui()
  const fields = useFields()
  return (
    <div className="flex flex-wrap gap-2 empty:hidden">
      <ScopeChip />
      {fields.map((f) => {
        const text = f.options.find(([v]) => v === get(f.key))?.[1]
        return (
          text && (
            <RemovableChip key={f.key} label={t`Remove the filter ${text}`} onRemove={() => set({ [f.key]: "" })}>
              {text}
            </RemovableChip>
          )
        )
      })}
    </div>
  )
}
