import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { Stats } from "@/components/Stats"
import { useAnalyticsProperties } from "@/features/analytics/properties"
import { useAnalytics } from "@/features/analytics/queries"
import { viewLink } from "@/features/analytics/views"
import type { DocsScope } from "@/features/docs/queries"

function matches(domain: string, host: string) {
  const d = domain.toLowerCase()
  return d.startsWith("*.") ? host.endsWith(d.slice(1)) : host === d
}

export function Traffic({ scope, page, ratings }: { scope: DocsScope; page: string; ratings: number }) {
  const { t, i18n } = useLingui()
  const url = URL.canParse(page) ? new URL(page) : undefined
  const host = url?.hostname.toLowerCase() ?? ""
  const own = (useAnalyticsProperties().data?.items ?? []).filter((p) => p.inbox_id === scope.inboxId)
  const property = own.find((p) => p.domains.some((d) => matches(d, host))) ?? own[0]
  const period = `${scope.days}d` as const
  const query = useAnalytics(
    property?.id ?? "",
    {
      metrics: ["pageviews", "visitors"],
      range: { period },
      filters: [
        { dimension: "page", op: "is", values: [url?.pathname ?? ""] },
        { dimension: "hostname", op: "is", values: [host] },
      ],
    },
    !!url
  )
  if (!property || !url) return null
  const number = new Intl.NumberFormat(i18n.locale, { maximumFractionDigits: 1 })
  const views = query.data?.totals.pageviews ?? 0
  const search = new URLSearchParams([
    ["period", period],
    ["f", `page:is:${url.pathname}`],
    ["f", `hostname:is:${host}`],
  ])
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 className="me-auto font-semibold">
          <Trans>Visits</Trans>
        </h2>
        <LinkButton variant="ghost" size="sm" to={viewLink(property.id, "pages", `?${search}`)}>
          <Trans>Open in Visitors</Trans>
        </LinkButton>
      </div>
      {query.error ? (
        <ErrorAlert error={query.error} />
      ) : (
        <Stats
          loading={query.isPending}
          stats={[
            { key: "views", label: t`Views`, value: number.format(views) },
            { key: "visitors", label: t`Visitors`, value: number.format(query.data?.totals.visitors ?? 0) },
            ...(views > 0
              ? [{ key: "rate", label: t`Ratings per 1,000 views`, value: number.format((ratings / views) * 1000) }]
              : []),
          ]}
        />
      )}
    </section>
  )
}
