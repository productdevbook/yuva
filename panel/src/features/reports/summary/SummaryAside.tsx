import { Trans, useLingui } from "@lingui/react/macro"
import { BellIcon, FlagIcon, StickyNoteIcon, TriangleAlertIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { alertTime, useAlertText } from "@/features/analytics/alertText"
import { useAlerts, useAnnotations } from "@/features/analytics/queries"
import type { ReportPeriod } from "@/features/reports/period"
import type { Summary } from "@/features/reports/summary/data"
import { DataNote } from "@/features/reports/SupportSummary"
import type { AnalyticsProperty } from "@/lib/api"
import { formatDate } from "@/lib/format"

function Heading({ icon, children, end }: { icon: React.ReactNode; children: React.ReactNode; end?: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 text-sm font-medium [&_svg]:size-4 [&_svg]:text-muted-foreground">
      {icon}
      <span className="flex-1">{children}</span>
      {end}
    </h2>
  )
}

function PropertyAlerts({ p, from }: { p: AnalyticsProperty; from: string }) {
  const { i18n } = useLingui()
  const text = useAlertText()
  const items = (useAlerts(p.id).data?.pages.flatMap((x) => x.items) ?? []).filter((a) => a.day >= from).slice(0, 3)
  return items.map((a) => (
    <li key={a.id} className="flex gap-2 text-[13px]">
      <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" />
      <span className="flex min-w-0 flex-col">
        <span className="font-medium">{text.kind[a.kind]}</span>
        <span dir="auto">{text.sentence(a)}</span>
        <span className="text-muted-foreground">
          {p.name} · {alertTime(a, i18n.locale, p.timezone)}
        </span>
      </span>
    </li>
  ))
}

function PropertyNotes({ p, range }: { p: AnalyticsProperty; range: { from: string; to: string } }) {
  const { i18n } = useLingui()
  const notes = (useAnnotations(p.id, range.from, range.to).data ?? []).filter((n) => n.kind === "note").slice(0, 4)
  return notes.map((n) => (
    <li key={n.id} className="flex gap-2 text-[13px]">
      <FlagIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <Link to={`/analytics/${p.id}`} className="flex min-w-0 flex-col hover:underline">
        <span dir="auto">{n.text}</span>
        <span className="text-muted-foreground">
          {formatDate(`${n.starts_on}T12:00:00Z`, i18n.locale)} · {p.name}
        </span>
      </Link>
    </li>
  ))
}

export function SummaryAside({ s, period }: { s: Summary; period: ReportPeriod }) {
  const shown = s.properties.slice(0, 3)
  return (
    <>
      {shown.length > 0 && (
        <>
          <section className="flex flex-col gap-3">
            <Heading
              icon={<BellIcon />}
              end={
                <Link
                  to={`/analytics/${shown[0]!.id}/settings?tab=alerts`}
                  className="text-xs font-normal text-muted-foreground hover:underline"
                >
                  <Trans>Alert settings</Trans>
                </Link>
              }
            >
              <Trans>Alerts</Trans>
            </Heading>
            <ul className="flex flex-col gap-3 empty:hidden">
              {shown.map((p) => (
                <PropertyAlerts key={p.id} p={p} from={period.range.from} />
              ))}
            </ul>
          </section>
          <section className="flex flex-col gap-3 border-t pt-5">
            <Heading icon={<StickyNoteIcon />}>
              <Trans>Notes</Trans>
            </Heading>
            <ul className="flex flex-col gap-3 empty:hidden">
              {shown.map((p) => (
                <PropertyNotes key={p.id} p={p} range={period.range} />
              ))}
            </ul>
          </section>
        </>
      )}
      <p className="border-t pt-5 text-[13px] text-muted-foreground">
        <DataNote built={s.built} open={period.range.to >= period.today} />
      </p>
    </>
  )
}
