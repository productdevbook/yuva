import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { scoped } from "@/app/places"
import { useDocsSummary } from "@/features/docs/queries"
import { Box } from "@/features/public/Box"
import { Tiles } from "@/features/public/Tiles"
import type { Reports } from "@/features/public/useSummary"
import { useProduct, useProductInbox } from "@/lib/products"

export function helpfulOf(report: {
  top_articles: { article_id: string; helpful_up: number; helpful_down: number }[]
  most_down: { article_id: string; helpful_up: number; helpful_down: number }[]
}) {
  const seen = new Map([...report.most_down, ...report.top_articles].map((a) => [a.article_id, a]))
  let up = 0
  let down = 0
  for (const a of seen.values()) {
    up += a.helpful_up
    down += a.helpful_down
  }
  return { up, down }
}

export function SummaryReaders({ reports }: { reports: Reports }) {
  const { t, i18n } = useLingui()
  const product = useProduct().id
  const docs = useDocsSummary({ inboxId: useProductInbox(), site: "", days: 30 }).data?.totals
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = (n: number) =>
    new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 }).format(n)
  const all = [...reports.values()]
  if (all.length === 0 && !docs) return null
  const searches = all.reduce((n, r) => n + r.searches, 0)
  const missed = all.reduce((n, r) => n + r.no_result_searches, 0)
  const clicks = all.reduce((n, r) => n + r.clicks, 0)
  const help = all.map(helpfulOf).reduce((a, b) => ({ up: a.up + b.up, down: a.down + b.down }), { up: 0, down: 0 })
  const share = (v: { up: number; down: number }) => (v.up + v.down > 0 ? percent(v.up / (v.up + v.down)) : "—")
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {all.length > 0 && (
        <Box
          title={<Trans>What readers search for</Trans>}
          side={
            <>
              <Trans>Last 30 days</Trans>
              <Link
                to={`${scoped("/knowledge", product)}${product ? "&" : "?"}tab=report`}
                className="text-foreground hover:underline"
              >
                <Trans>Search gaps</Trans>
              </Link>
            </>
          }
        >
          <Tiles
            tiles={[
              { key: "s", value: number.format(searches), label: <Trans>searches</Trans> },
              {
                key: "m",
                value: number.format(missed),
                tone: missed > 0 ? "warn" : undefined,
                label: searches ? (
                  <Trans>found nothing, {percent(missed / searches)}</Trans>
                ) : (
                  <Trans>found nothing</Trans>
                ),
              },
              { key: "c", value: number.format(clicks), label: <Trans>opened a result</Trans> },
            ]}
          />
        </Box>
      )}
      <Box title={<Trans>Was this page helpful?</Trans>} side={<Trans>Last 30 days</Trans>} label={t`Helpful`}>
        <Tiles
          tiles={[
            { key: "h", value: share(help), label: <Trans>yes, in articles</Trans> },
            { key: "d", value: docs ? share(docs) : "—", label: <Trans>yes, in docs</Trans> },
          ]}
        />
      </Box>
    </div>
  )
}
