import { useLingui } from "@lingui/react/macro"
import { Fragment } from "react"
import { Link } from "@hamur/adapter-react"

import type { FactRow } from "@/components/Facts"
import { useConditionText } from "@/features/broadcasts/audience"
import { useRuleText } from "@/features/broadcasts/Details"
import { listLink } from "@/features/broadcasts/listQueries"
import { useNumber } from "@/features/broadcasts/numbers"
import { usePaceSummary } from "@/features/broadcasts/pace"
import { useListNames } from "@/features/broadcasts/trigger"
import { useScoped } from "@/features/broadcasts/useScoped"
import type { Broadcast } from "@/lib/api"
import { useLanguageName } from "@/lib/format"
import { wallClock, zoneCity, zonedDateTime, zoneLabel } from "@/lib/zones"

function Section({ title, rows }: { title: string; rows: FactRow[] }) {
  return (
    <section data-side className="y-sec">
      <h3>{title}</h3>
      <dl className="y-fa">
        {rows.map(([label, value, key]) => (
          <Fragment key={key ?? label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
    </section>
  )
}

export function BroadcastFacts({ b, people }: { b: Broadcast; people?: number }) {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const at = useScoped()
  const listName = useListNames(b.inbox_id)
  const condition = useConditionText()
  const rule = useRuleText(b.inbox_id, b.audience.rules)
  const language = useLanguageName()
  const pace = usePaceSummary()(b.pace)
  const a = b.audience
  const hours = b.send_window
  const count = people ?? (b.counts.recipients > 0 ? b.counts.recipients : undefined)
  const stamp = (iso: string) =>
    `${zonedDateTime(iso, b.timezone, i18n.locale)} ${zoneLabel(b.timezone, new Date(iso), i18n.locale)}`
  const filters = [...a.conditions.map(condition), ...a.rules.map(rule)]
  const to: FactRow[] = [
    [
      t`List`,
      a.list_ids.length > 0 ? (
        <span key="lists" className="flex flex-col items-end">
          {a.list_ids.map((id) => (
            <Link key={id} to={at(listLink(id))} className="y-lk">
              {listName(id)}
            </Link>
          ))}
        </span>
      ) : (
        <span key="none" className="y-q">{t`None chosen`}</span>
      ),
    ],
    [t({ message: "Subscribers", context: "broadcast facts" }), count !== undefined ? num(count) : "—"],
    [t`Condition`, filters.length > 0 ? filters.join(" · ") : t({ message: "None", context: "condition" })],
    ...(a.locales.length > 0 ? [[t`Languages`, a.locales.map(language).join(", ")] as FactRow] : []),
  ]
  const moment: FactRow =
    b.state === "draft"
      ? [t({ message: "Sending", context: "broadcast facts" }), t`When you send it`]
      : b.state === "scheduled" && b.scheduled_at
        ? [t`Goes out`, stamp(b.scheduled_at)]
        : [t({ message: "Sent", context: "broadcast facts" }), b.started_at ? stamp(b.started_at) : "—"]
  const when: FactRow[] = [
    moment,
    ...(b.finished_at && b.state !== "draft" ? [[t`Finished`, stamp(b.finished_at)] as FactRow] : []),
    [t`Time zone`, zoneCity(b.timezone)],
    [t`Sending pace`, pace],
    [
      t`Sending hours`,
      hours ? `${wallClock(hours.start, i18n.locale)}–${wallClock(hours.end, i18n.locale)}` : t`Any time`,
    ],
  ]
  const tracking: FactRow[] = [
    [t({ message: "Clicks", context: "broadcast facts" }), b.click_tracking ? t`Counted` : t`Not counted`],
    [t`UTM tags`, b.utm ? b.utm_campaign || t`Added` : t`Not added`],
  ]
  return (
    <>
      <Section title={t({ message: "To", context: "broadcast facts" })} rows={to} />
      <Section title={t({ message: "When", context: "broadcast facts" })} rows={when} />
      <Section title={t({ message: "Tracking", context: "broadcast facts" })} rows={tracking} />
    </>
  )
}
