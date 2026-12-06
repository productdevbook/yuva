import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { DatesDialog } from "@/components/DatesDialog"
import { PickSelect } from "@/components/PickSelect"
import {
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { PERIODS, todayIso, useView, type Period } from "@/features/analytics/state"
import { useAnalyticsText } from "@/features/analytics/text"
import { formatDate } from "@/lib/format"

const CUSTOM = "custom"
const PICK = "pick"

function daysAgo(n: number) {
  return new Date(Date.parse(`${todayIso()}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10)
}

function useSpan() {
  const { i18n } = useLingui()
  const day = (d: string) => formatDate(`${d}T12:00:00Z`, i18n.locale)
  return (from: string, to: string) => `${day(from)} – ${day(to)}`
}

export function PeriodPicker() {
  const { t } = useLingui()
  const text = useAnalyticsText()
  const span = useSpan()
  const { view, setRange } = useView()
  const [picking, setPicking] = useState(false)
  const { period, from, to } = view.range
  return (
    <div className="w-44">
      <PickSelect
        label={t`Range`}
        value={period ?? CUSTOM}
        options={[
          ...PERIODS.map((p): [string, string] => [p, text.period[p]]),
          ...(from && to ? [[CUSTOM, span(from, to)] as [string, string]] : []),
          [PICK, t`Custom range…`],
        ]}
        onChange={(v) => {
          if (v === PICK) setPicking(true)
          else if (v !== CUSTOM) setRange({ period: v as Period })
        }}
      />
      {picking && (
        <DatesDialog
          title={<Trans>Show the days</Trans>}
          initial={from && to ? { from, to } : { from: daysAgo(29), to: todayIso() }}
          max={todayIso()}
          onPick={setRange}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  )
}

export function useCompareMenu() {
  const span = useSpan()
  const { view, setCompare } = useView()
  const [picking, setPicking] = useState(false)
  const c = view.compare
  const custom = c?.from && c.to ? { from: c.from, to: c.to } : undefined
  const menu = (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Trans>Compare with</Trans>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-56">
        <DropdownMenuRadioGroup
          value={c?.with ?? "none"}
          onValueChange={(v) => {
            if (v === "none") setCompare(undefined)
            else if (v === "previous" || v === "year") setCompare({ with: v })
          }}
        >
          <DropdownMenuRadioItem value="none">
            <Trans>No comparison</Trans>
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="previous">
            <Trans>Period before</Trans>
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="year">
            <Trans>A year earlier</Trans>
          </DropdownMenuRadioItem>
          {custom && <DropdownMenuRadioItem value="range">{span(custom.from, custom.to)}</DropdownMenuRadioItem>}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => setPicking(true)}>
          <Trans>Other days…</Trans>
        </DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
  const dialog = picking && (
    <DatesDialog
      title={<Trans>Compare with the days</Trans>}
      initial={custom ?? { from: daysAgo(59), to: daysAgo(30) }}
      max={todayIso()}
      onPick={(r) => setCompare({ with: "range", ...r })}
      onClose={() => setPicking(false)}
    />
  )
  return { menu, dialog, active: !!c }
}
