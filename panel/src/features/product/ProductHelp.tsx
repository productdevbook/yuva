import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { scoped } from "@/app/places"
import { Button } from "@/components/ui/button"
import { useHelpCenterOf } from "@/features/product/queries"
import { useHelpCollections, useHelpReport } from "@/features/help/centerQueries"
import { NewArticle } from "@/features/help/NewArticle"
import { Box } from "@/features/public/Box"
import { Tiles } from "@/features/public/Tiles"
import type { HelpCenter } from "@/lib/api"

const SCRUBBED = "(scrubbed)"
const SHOWN = 3

function Gaps({ center, productId }: { center: HelpCenter; productId: string }) {
  const { t, i18n } = useLingui()
  const report = useHelpReport(center.id, 7)
  const collections = useHelpCollections(center.id).data ?? []
  const [writing, setWriting] = useState<string | null>(null)
  const r = report.data
  if (!r) return null
  const number = new Intl.NumberFormat(i18n.locale)
  const missed = r.no_result_queries.filter((q) => q.query !== SCRUBBED)
  const { articles, published_articles } = center.counts
  return (
    <Box
      title={t`Help center`}
      side={
        <>
          <Trans>Last 7 days</Trans>
          <Link to={scoped("/knowledge", productId)} className="text-foreground hover:underline">
            <Trans>All</Trans>
          </Link>
        </>
      }
    >
      <Tiles
        tiles={[
          { key: "searches", value: number.format(r.searches), label: <Trans>searches</Trans> },
          {
            key: "missed",
            value: number.format(r.no_result_searches),
            tone: r.no_result_searches > 0 ? "warn" : undefined,
            label: <Trans>found nothing</Trans>,
          },
          {
            key: "articles",
            value: number.format(published_articles),
            label:
              articles > published_articles ? (
                <Plural value={articles - published_articles} one="article, # draft" other="articles, # drafts" />
              ) : (
                <Trans>articles</Trans>
              ),
          },
        ]}
      />
      {missed.length > 0 && (
        <>
          <h3 className="border-y bg-band px-4 py-1.5 text-xs font-medium text-muted-foreground">
            <Trans>Searched, no article</Trans>
          </h3>
          <ul className="flex flex-col divide-y">
            {missed.slice(0, SHOWN).map((q) => (
              <li key={`${q.locale}:${q.query}`} className="flex items-center gap-3 px-4 py-2 text-sm">
                <code dir="auto" className="min-w-0 flex-1 truncate rounded bg-muted px-1.5 py-0.5 text-xs">
                  {q.query}
                </code>
                <span className="shrink-0 text-muted-foreground">
                  <Plural value={q.searches} one="# search" other="# searches" />
                </span>
                <Button variant="outline" size="sm" onClick={() => setWriting(q.query)}>
                  <Trans>Write an article</Trans>
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {writing !== null && (
        <NewArticle
          center={center}
          collections={collections}
          collectionId=""
          title={writing}
          onClose={() => setWriting(null)}
        />
      )}
    </Box>
  )
}

export function ProductHelp({ productId }: { productId: string }) {
  const center = useHelpCenterOf(productId).data
  return center ? <Gaps center={center} productId={productId} /> : null
}
