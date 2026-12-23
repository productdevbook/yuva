import { Plural, Trans, useLingui } from "@lingui/react/macro"

import { Box } from "@/components/Box"
import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import type { useHelpReport } from "@/features/help/centerQueries"
import type { HelpCenter } from "@/lib/api"
import { useLanguageName } from "@/lib/format"

const SCRUBBED = "(scrubbed)"

export function SearchGaps({
  center,
  report,
  onWrite,
}: {
  center: HelpCenter
  report: ReturnType<typeof useHelpReport>
  onWrite: (title: string) => void
}) {
  const { t } = useLingui()
  const language = useLanguageName()
  const r = report.data
  const gaps = r?.no_result_queries ?? []
  const days = r?.days ?? 30
  const many = center.locales.length > 1
  if (report.error && !r) return <ErrorAlert error={report.error} onRetry={() => void report.refetch()} />
  return (
    <Box
      title={<Trans>Searches that found nothing</Trans>}
      note={t`last ${days} days`}
      label={t`Searches with no result`}
    >
      {report.isPending ? (
        <RowSkeletons count={3} />
      ) : gaps.length === 0 ? (
        <EmptyPage title={<Trans>Every search found something.</Trans>} />
      ) : (
        gaps.map((q) => {
          const scrubbed = q.query === SCRUBBED
          return (
            <div key={`${q.locale}:${q.query}`} className="y-li">
              <span className="y-grow">
                <span className="y-t" dir="auto">
                  {scrubbed ? <Trans>An address, a link or a number</Trans> : `"${q.query}"`}
                </span>
                <br />
                <span className="y-sub">
                  <Plural value={q.searches} one="# search, no result" other="# searches, no result" />
                  {many && ` · ${language(q.locale)}`}
                </span>
              </span>
              {!scrubbed && (
                <Button variant="outline" size="sm" onClick={() => onWrite(q.query)}>
                  <Trans>Write an article</Trans>
                </Button>
              )}
            </div>
          )
        })
      )}
    </Box>
  )
}
