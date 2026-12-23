import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, ListFilterIcon } from "lucide-react"
import { useState } from "react"

import { DatesDialog } from "@/components/DatesDialog"
import { MenuButton } from "@/components/MenuButton"
import { PickSelect } from "@/components/PickSelect"
import { PopoverButton } from "@/components/PopoverButton"
import { RemovableChip } from "@/components/RemovableChip"
import { Seg } from "@/components/Seg"
import { Button } from "@/components/ui/button"
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu"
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

const QUICK = ["7d", "30d", "month"] as const

export function ReportPeriodPicker({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const names = usePresetNames()
  const [picking, setPicking] = useState(false)
  const { preset, range } = period
  const day = (d: string) => formatDate(`${d}T12:00:00Z`, i18n.locale)
  const quick = (QUICK as readonly string[]).includes(preset)
  const others = PRESETS.filter((p) => p !== "custom" && !(QUICK as readonly string[]).includes(p))
  return (
    <div className="flex items-center gap-1">
      <Seg
        label={t`Period`}
        value={quick ? preset : ""}
        options={[
          ["7d", t`7 days`],
          ["30d", t`30 days`],
          ["month", names.month],
        ]}
        onChange={(v) => period.setPreset(v as Preset)}
      />
      <MenuButton
        align="end"
        className="w-56"
        button={
          <Button variant={quick ? "ghost" : "outline"} size="sm" className="max-w-48 max-sm:h-10">
            <span className="truncate">
              {quick ? t`Other` : preset === "custom" ? `${day(range.from)} – ${day(range.to)}` : names[preset]}
            </span>
            <ChevronDownIcon data-icon="inline-end" />
          </Button>
        }
      >
        <DropdownMenuRadioGroup
          value={quick ? "" : preset}
          onValueChange={(v: string) => (v === PICK ? setPicking(true) : period.setPreset(v as Preset))}
        >
          {others.map((p) => (
            <DropdownMenuRadioItem closeOnClick key={p} value={p}>
              {names[p]}
            </DropdownMenuRadioItem>
          ))}
          <DropdownMenuRadioItem closeOnClick value={PICK}>
            {t`Custom range…`}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </MenuButton>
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
