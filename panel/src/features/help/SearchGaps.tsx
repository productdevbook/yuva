import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { Choices } from "@/components/Choices"
import { DataTable } from "@/components/DataTable"
import { ErrorAlert } from "@/components/ErrorAlert"
import { ScopeChip } from "@/components/ScopeChip"
import { SettingsPart } from "@/components/SettingsPart"
import { Stats } from "@/components/Stats"
import { Button } from "@/components/ui/button"
import { useHelpReport } from "@/features/help/centerQueries"
import { CommentsLink } from "@/features/help/CommentsLink"
import { useGo } from "@/features/public/useGo"
import { useAddress } from "@/hooks/use-address"
import type { HelpCenter, HelpReportArticle } from "@/lib/api"
import { useLanguageName } from "@/lib/format"

const DAYS = [7, 30, 90] as const
const SCRUBBED = "(scrubbed)"

function ReadArticles({
  center,
  label,
  rows,
  loading,
  empty,
}: {
  center: HelpCenter
  label: string
  rows: HelpReportArticle[]
  loading: boolean
  empty: React.ReactNode
}) {
  const { t, i18n } = useLingui()
  const { at } = useGo()
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  return (
    <DataTable
      label={label}
      rows={rows}
      loading={loading}
      empty={empty}
      rowKey={(a) => a.article_id}
      columns={[
        {
          key: "title",
          head: t`Article`,
          text: true,
          cell: (a) => (
            <Link
              to={at(`/knowledge/${center.id}/articles/${a.article_id}`, { locale: center.default_locale })}
              className="font-medium hover:underline"
            >
              {a.title}
            </Link>
          ),
        },
        { key: "views", head: t`Views`, cell: (a) => number.format(a.views) },
        {
          key: "helpful",
          head: t`Helpful`,
          cell: (a) => {
            const votes = a.helpful_up + a.helpful_down
            return votes > 0 && percent.format(a.helpful_up / votes)
          },
        },
        {
          key: "comments",
          head: t`Comments`,
          cell: (a) => <CommentsLink articleId={a.article_id} count={a.comments} />,
        },
        { key: "chats", head: t`Chats started`, from: "md", cell: (a) => number.format(a.conversations) },
        { key: "sent", head: t`Sent`, from: "md", cell: (a) => number.format(a.sent) },
      ]}
    />
  )
}

export function SearchGaps({ center, onWrite }: { center: HelpCenter; onWrite: (title: string) => void }) {
  const { t, i18n } = useLingui()
  const language = useLanguageName()
  const { params, set } = useAddress()
  const days = DAYS.find((d) => String(d) === params.get("days")) ?? 30
  const report = useHelpReport(center.id, days)
  const r = report.data
  const number = new Intl.NumberFormat(i18n.locale)
  const value = (n?: number) => (n === undefined ? "" : number.format(n))
  if (report.error && !r) return <ErrorAlert error={report.error} onRetry={() => void report.refetch()} />
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Choices
          label={t`Report period`}
          value={String(days)}
          options={DAYS.map((d) => [String(d), t`Last ${d} days`])}
          onChange={(v) => set({ days: v === "30" ? "" : v })}
        />
        <ScopeChip />
      </div>
      <SettingsPart
        title={<Trans>Searches with no result</Trans>}
        text={<Trans>Words visitors typed that found nothing. A new article for each is the fastest fix.</Trans>}
      >
        <DataTable
          label={t`Searches with no result`}
          rows={r?.no_result_queries ?? []}
          loading={report.isPending}
          empty={<Trans>Every search found something.</Trans>}
          rowKey={(q) => `${q.locale}:${q.query}`}
          columns={[
            {
              key: "query",
              head: t`Search`,
              text: true,
              cell: (q) => (
                <span dir="auto" className="font-medium">
                  {q.query === SCRUBBED ? <Trans>An address, a link or a number</Trans> : q.query}
                </span>
              ),
            },
            { key: "language", head: t`Language`, text: true, from: "sm", cell: (q) => language(q.locale) },
            { key: "searches", head: t`Searches`, cell: (q) => number.format(q.searches) },
            {
              key: "write",
              head: <span className="sr-only">{t`Write`}</span>,
              cell: (q) =>
                q.query !== SCRUBBED && (
                  <Button variant="outline" size="sm" onClick={() => onWrite(q.query)}>
                    <Trans>Write</Trans>
                  </Button>
                ),
            },
          ]}
        />
      </SettingsPart>
      <SettingsPart title={<Trans>What visitors read</Trans>}>
        <Stats
          loading={report.isPending}
          stats={[
            { key: "views", label: t`Article views`, value: value(r?.views) },
            { key: "searches", label: t`Searches`, value: value(r?.searches) },
            { key: "none", label: t`Searches with no result`, value: value(r?.no_result_searches) },
            { key: "clicks", label: t`Results opened`, value: value(r?.clicks) },
          ]}
        />
        <ReadArticles
          center={center}
          label={t`Top articles`}
          rows={r?.top_articles ?? []}
          loading={report.isPending}
          empty={<Trans>No article was read in this period.</Trans>}
        />
      </SettingsPart>
      <SettingsPart title={<Trans>Articles that did not help</Trans>}>
        <ReadArticles
          center={center}
          label={t`Articles that did not help`}
          rows={r?.most_down ?? []}
          loading={report.isPending}
          empty={<Trans>No article got a “no” in this period.</Trans>}
        />
      </SettingsPart>
    </>
  )
}
