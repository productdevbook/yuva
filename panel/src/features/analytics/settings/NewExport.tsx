import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { PickSelect } from "@/components/PickSelect"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Filters } from "@/features/analytics/Filters"
import { PeriodPicker } from "@/features/analytics/PeriodPicker"
import { useExportActions, useHealth } from "@/features/analytics/queries"
import { FILTER_DIMENSIONS, todayIso, useView, useViewSearch } from "@/features/analytics/state"
import { useAnalyticsText } from "@/features/analytics/text"
import { ApiError, type AnalyticsExportKind, type AnalyticsFilterDimension, type AnalyticsProperty } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { useSession } from "@/lib/session"

const NONE = "none"
const VIEW_DIMS = FILTER_DIMENSIONS.filter((d) => d !== "prop")
const DAILY_DIMS = VIEW_DIMS.filter((d) => d !== "event")
const VIEW_METRICS = ["visitors", "visits", "pageviews", "bounce_rate", "visit_duration"] as const
const DAY = 86_400_000

const at = (day: string) => Date.parse(`${day}T00:00:00Z`)

function RawDays({
  from,
  to,
  since,
  problem,
  onChange,
}: {
  from: string
  to: string
  since?: string
  problem: "long" | "early" | null
  onChange: (from: string, to: string) => void
}) {
  const { i18n } = useLingui()
  const rawDay = since ? formatDate(`${since}T12:00:00Z`, i18n.locale) : ""
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field>
          <FieldLabel htmlFor="export-from">
            <Trans context="date range">From</Trans>
          </FieldLabel>
          <Input
            id="export-from"
            type="date"
            value={from}
            min={since}
            max={to}
            onChange={(e) => onChange(e.target.value, to)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="export-to">
            <Trans context="date range">To</Trans>
          </FieldLabel>
          <Input
            id="export-to"
            type="date"
            value={to}
            min={from}
            max={todayIso()}
            onChange={(e) => onChange(from, e.target.value)}
          />
        </Field>
      </div>
      {problem === "long" ? (
        <FieldError>
          <Trans>Raw exports cover at most 31 days.</Trans>
        </FieldError>
      ) : problem === "early" ? (
        <FieldError>
          <Trans>Detailed records are kept since {rawDay}.</Trans>
        </FieldError>
      ) : null}
    </>
  )
}

export function NewExport({ p }: { p: AnalyticsProperty }) {
  const { t } = useLingui()
  const text = useAnalyticsText()
  const { canManage } = useSession()
  const { view } = useView()
  const search = useViewSearch()
  const { create } = useExportActions(p.id)
  const since = useHealth(p.id, 1).data?.raw_window_from
  const [kind, setKind] = useState<AnalyticsExportKind>("view")
  const [format, setFormat] = useState<"csv" | "ndjson">("csv")
  const [dim, setDim] = useState<AnalyticsFilterDimension>("page")
  const [daily, setDaily] = useState<AnalyticsFilterDimension | typeof NONE>(NONE)
  const [to, setTo] = useState(todayIso())
  const [from, setFrom] = useState(new Date(at(todayIso()) - 6 * DAY).toISOString().slice(0, 10))
  const span = from && to ? Math.round((at(to) - at(from)) / DAY) + 1 : 0
  const problem = span > 31 ? "long" : since && from && from < since ? "early" : null
  const raw = kind === "raw"
  const filtered = view.filters.length > 0
  const submit = () => {
    if (kind === "view")
      create.mutate({
        kind,
        format,
        query: {
          metrics: [...VIEW_METRICS],
          dimensions: [dim],
          range: view.range,
          filters: view.filters,
          limit: 1000,
          insights: false,
        },
      })
    else if (kind === "daily")
      create.mutate({ kind, format, range: view.range, ...(daily === NONE ? {} : { dimension: daily }) })
    else create.mutate({ kind, format: "ndjson", range: { from, to } })
  }
  const error = create.error instanceof ApiError ? create.error : null
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <FieldGroup>
        <Field>
          <Choices<AnalyticsExportKind>
            label={t`What to export`}
            value={kind}
            onChange={setKind}
            options={[
              ["view", t`Current view`],
              ["daily", t`Day by day`],
              ...(canManage ? [["raw", t`Raw events`] as const] : []),
            ]}
          />
          <FieldDescription>
            {raw ? (
              <Trans>
                Every event with its visit’s page, source, place and device, as NDJSON. Visits are numbered within the
                file; there is no visitor id, address or contact. At most 31 days.
              </Trans>
            ) : kind === "daily" ? (
              <Trans>
                One row per day with visitors, visits, views, bounce rate, durations and scroll depth. At most 400 days.
              </Trans>
            ) : filtered ? (
              <Trans>Every row of the range and the filters you are looking at, without a comparison.</Trans>
            ) : (
              <Trans>Every row of the range you are looking at, without a comparison.</Trans>
            )}
          </FieldDescription>
        </Field>
        {raw ? (
          <RawDays
            from={from}
            to={to}
            since={since}
            problem={problem}
            onChange={(a, b) => {
              setFrom(a)
              setTo(b)
            }}
          />
        ) : (
          <>
            <Field>
              <FieldLabel htmlFor="export-rows">
                {kind === "view" ? <Trans>Rows</Trans> : <Trans>Broken down by</Trans>}
              </FieldLabel>
              {kind === "view" ? (
                <PickSelect
                  id="export-rows"
                  value={dim}
                  onChange={(v) => setDim(v as typeof dim)}
                  options={VIEW_DIMS.map((d) => [d, text.dimension[d]])}
                />
              ) : (
                <PickSelect
                  id="export-rows"
                  value={daily}
                  onChange={(v) => setDaily(v as typeof daily)}
                  options={[[NONE, t`Nothing`], ...DAILY_DIMS.map((d): [string, string] => [d, text.dimension[d]])]}
                />
              )}
            </Field>
            <div className="flex flex-wrap gap-3">
              <PeriodPicker />
              <Choices
                label={t`Format`}
                value={format}
                onChange={setFormat}
                options={[
                  ["csv", "CSV"],
                  ["ndjson", "NDJSON"],
                ]}
              />
            </div>
            {kind === "view" && (
              <div className="flex flex-wrap items-center gap-2">
                <Filters />
                <LinkButton variant="ghost" size="xs" to={`/analytics/${p.id}${search}`}>
                  <Trans>Change the filters</Trans>
                </LinkButton>
              </div>
            )}
          </>
        )}
      </FieldGroup>
      {error?.status === 429 ? (
        <FieldError>
          <Trans>Three exports are already running in this workspace. Try again when one finishes.</Trans>
        </FieldError>
      ) : error?.code === "range_too_large" || error?.code === "needs_raw_window" ? (
        <FieldError>
          <Trans>This range cannot be exported. Pick a shorter one, or one inside the detailed records.</Trans>
        </FieldError>
      ) : (
        <ErrorAlert error={create.error} />
      )}
      <Button
        type="submit"
        variant="outline"
        className="self-start"
        disabled={create.isPending || (raw && (span < 1 || !!problem))}
      >
        <Trans>Export</Trans>
      </Button>
    </form>
  )
}
