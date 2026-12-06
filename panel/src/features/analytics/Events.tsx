import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useSearchParams } from "react-router"

import { BackButton } from "@/components/BackButton"
import { Choices } from "@/components/Choices"
import { LinkButton } from "@/components/LinkButton"
import { Stats } from "@/components/Stats"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useCurrentProperty } from "@/features/analytics/current"
import { EventTable } from "@/features/analytics/EventTable"
import { useAnalytics, useShare } from "@/features/analytics/queries"
import { QueryProblem } from "@/features/analytics/QueryProblem"
import { useRevenueStats } from "@/features/analytics/Revenue"
import { useView } from "@/features/analytics/state"
import { formatMetric, num, useAnalyticsText, valueText } from "@/features/analytics/text"
import { useAddress } from "@/hooks/use-address"
import type { AnalyticsFilter } from "@/lib/api"

const BUILT_IN_URL = ["outbound_click", "file_download"]

function EventDetail({ name }: { name: string }) {
  const { t, i18n } = useLingui()
  const text = useAnalyticsText()
  const property = useCurrentProperty()
  const { view, addFilter } = useView()
  const share = useShare()
  const { params, set } = useAddress()
  const revenueStats = useRevenueStats()
  const [other, setOther] = useState("")
  const prop = params.get("prop") ?? ""
  const children = property.audience === "children"
  const props = [
    ...new Set([...(BUILT_IN_URL.includes(name) ? ["url"] : []), ...(children ? [] : property.tracked_props)]),
  ]
  const only: AnalyticsFilter = { dimension: "event", op: "is", values: [name] }
  const filters = [...view.filters.filter((f) => f.dimension !== "event"), only]
  const totals = useAnalytics(property.id, {
    metrics: ["visitors", "events", "revenue"],
    dimensions: ["event"],
    range: view.range,
    filters,
    limit: 1,
  })
  const row = totals.data?.rows[0]
  return (
    <div className="flex flex-col gap-5">
      <BackButton onClick={() => set({ event: "", prop: "" })}>
        <Trans>All events</Trans>
      </BackButton>
      <h2 className="text-lg font-semibold" dir="auto">
        {valueText(text, "event", name, i18n.locale)}
      </h2>
      <QueryProblem error={totals.error} />
      <Stats
        loading={totals.isPending}
        stats={[
          ...(["visitors", "events"] as const).map((m) => ({
            key: m,
            label: text.metric[m],
            value: formatMetric(m, num(row?.metrics, m) ?? 0, i18n.locale),
          })),
          ...revenueStats(row?.metrics.revenue),
        ]}
      />
      <div className="flex flex-wrap items-center gap-2">
        {props.length > 0 && (
          <Choices
            label={t`Props`}
            value={prop}
            options={props.map((k) => [k, k] as const)}
            onChange={(v) => set({ prop: v })}
          />
        )}
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (other.trim()) set({ prop: other.trim() })
          }}
        >
          <Input
            value={other}
            onChange={(e) => setOther(e.target.value)}
            maxLength={300}
            dir="ltr"
            placeholder={props.length > 0 ? t`Other prop` : t`Prop name, like plan`}
            aria-label={t`Prop name`}
            className="w-44"
          />
          {other.trim() && (
            <Button type="submit" variant="outline">
              <Trans>Show</Trans>
            </Button>
          )}
        </form>
      </div>
      {prop ? (
        <EventTable
          key={prop}
          title={prop}
          prop={prop}
          filters={filters}
          onPick={share ? undefined : (v) => addFilter("prop", v, "is", prop)}
          pickTitle={t`Keep only visits with this value`}
          csvName={`${property.name}-${name}-${prop}`}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          {children ? (
            <Trans>Properties for children keep no props, only the address of outbound links and downloads.</Trans>
          ) : (
            <Trans>Pick a prop to see the values this event carried.</Trans>
          )}
        </p>
      )}
    </div>
  )
}

function EventList() {
  const { t } = useLingui()
  const property = useCurrentProperty()
  const { view } = useView()
  const share = useShare()
  const [, setParams] = useSearchParams()
  return (
    <div className="flex flex-col gap-4">
      <EventTable
        title={t`Events`}
        filters={view.filters}
        onPick={(v) =>
          setParams((prev) => {
            const next = new URLSearchParams(prev)
            next.set("event", v)
            return next
          })
        }
        pickTitle={t`Show its props`}
        csvName={`${property.name}-events`}
      />
      {!share && (
        <LinkButton
          variant="link"
          size="sm"
          className="self-start px-0"
          to={`/analytics/${property.id}/settings?tab=install&snippet=events`}
        >
          <Trans>How to send events</Trans>
        </LinkButton>
      )}
    </div>
  )
}

export function Events() {
  const event = useAddress().params.get("event")
  return event ? <EventDetail key={event} name={event} /> : <EventList />
}
