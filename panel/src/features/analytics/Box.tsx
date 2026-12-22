import { Trans, useLingui } from "@lingui/react/macro"

import { Bars } from "@/components/Bars"
import { LinkButton } from "@/components/LinkButton"
import { PickSelect } from "@/components/PickSelect"
import { Skeleton } from "@/components/ui/skeleton"
import { Attribution } from "@/features/analytics/Attribution"
import { useCurrentProperty } from "@/features/analytics/current"
import { Card, CardBody } from "@/features/reports/Card"
import type { Group } from "@/features/analytics/dimensions"
import { useAnalytics, useShare } from "@/features/analytics/queries"
import { RowLabel } from "@/features/analytics/RowLabel"
import { scopeOf, useView, useViewSearch } from "@/features/analytics/state"
import { formatCompact, num, OTHER, useAnalyticsText } from "@/features/analytics/text"
import type { AnalyticsFilterDimension } from "@/lib/api"
import { ApiError } from "@/lib/api"
import { useState } from "react"

export function Box({ group, title, dims }: { group: Group; title: string; dims: AnalyticsFilterDimension[] }) {
  const { i18n } = useLingui()
  const text = useAnalyticsText()
  const property = useCurrentProperty()
  const share = useShare()
  const search = useViewSearch(true)
  const { view, addFilter } = useView()
  const [picked, setPicked] = useState(dims[0])
  const dim = dims.includes(picked) ? picked : dims[0]
  const q = useAnalytics(property.id, {
    metrics: ["visitors"],
    dimensions: [dim],
    range: view.range,
    ...scopeOf(view),
    limit: 6,
  })
  const rows = q.data?.rows ?? []
  const root = share ? `/share/${share.token}` : `/analytics/${property.id}`
  return (
    <Card
      title={title}
      actions={
        <>
          {dims.length > 1 && (
            <div className="w-36">
              <PickSelect
                label={title}
                value={dim}
                options={dims.map((d) => [d, text.dimension[d]])}
                onChange={(d) => setPicked(d as AnalyticsFilterDimension)}
              />
            </div>
          )}
          <LinkButton variant="ghost" size="sm" to={`${root}/${group}${search ? `${search}&` : "?"}by=${dim}`}>
            <Trans>All</Trans>
          </LinkButton>
        </>
      }
      footer={group === "locations" && <Attribution propertyId={property.id} />}
    >
      {q.isPending ? (
        <CardBody>
          <Skeleton className="h-44 w-full" />
        </CardBody>
      ) : rows.length === 0 ? (
        <CardBody>
          <p className="py-8 text-ink-quiet">
            {q.error instanceof ApiError ? (
              <Trans>Not available for this range.</Trans>
            ) : (
              <Trans>Nothing counted in this range.</Trans>
            )}
          </p>
        </CardBody>
      ) : (
        <Bars
          ruled
          label={title}
          rows={rows.map((r) => {
            const value = r.dimensions[0] ?? ""
            const visitors = num(r.metrics, "visitors") ?? 0
            return {
              key: value,
              label: <RowLabel dim={dim} row={r} />,
              value: visitors,
              shown: formatCompact(visitors, i18n.locale),
              onPick: value === OTHER || share ? undefined : () => addFilter(dim, value),
            }
          })}
        />
      )}
    </Card>
  )
}
