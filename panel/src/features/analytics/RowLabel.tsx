import { useLingui } from "@lingui/react/macro"

import { useShare } from "@/features/analytics/queries"
import { useView } from "@/features/analytics/state"
import { flag, isPathDimension, OTHER, useAnalyticsText, valueText } from "@/features/analytics/text"
import type { AnalyticsFilterDimension, AnalyticsRow } from "@/lib/api"

export function RowLabel({ dim, row }: { dim: AnalyticsFilterDimension; row: AnalyticsRow }) {
  const { i18n } = useLingui()
  const text = useAnalyticsText()
  const value = row.dimensions[0] ?? ""
  const country = dim === "country" ? value : dim === "region" || dim === "city" ? (row.country ?? "") : ""
  return (
    <>
      {country && <span aria-hidden>{flag(country)} </span>}
      <span dir={isPathDimension(dim) && value !== OTHER && value !== "" ? "ltr" : undefined}>
        {valueText(text, dim, value, i18n.locale)}
      </span>
      {dim === "city" && row.region && <span className="text-muted-foreground"> {row.region}</span>}
    </>
  )
}

export function FilterLabel({ dim, row }: { dim: AnalyticsFilterDimension; row: AnalyticsRow }) {
  const { t } = useLingui()
  const share = useShare()
  const { addFilter } = useView()
  const value = row.dimensions[0] ?? ""
  if (value === OTHER || share) return <RowLabel dim={dim} row={row} />
  return (
    <button
      type="button"
      title={t`Filter by this`}
      className="max-w-full truncate rounded-sm text-start outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      onClick={() => addFilter(dim, value)}
    >
      <RowLabel dim={dim} row={row} />
    </button>
  )
}
