import { Trans, useLingui } from "@lingui/react/macro"

import { ListTable, type ListColumn } from "@/components/List"
import { Pill } from "@/components/Pill"
import { articleTitle, collectionName } from "@/features/help/text"
import { TextState, useTextState } from "@/features/public/writing/states"
import type { Rows } from "@/hooks/use-rows"
import type { HelpArticleSummary, HelpCenter, HelpCollection, HelpReport } from "@/lib/api"
import { formatRelative, useLanguageName } from "@/lib/format"

type Stat = HelpReport["top_articles"][number]

function Languages({ a, locales }: { a: HelpArticleSummary; locales: string[] }) {
  const language = useLanguageName()
  const state = useTextState()
  const written = locales.flatMap((l) => {
    const text = a.translations.find((x) => x.locale === l)
    return text ? [{ l, text, code: l.split("-")[0].toUpperCase(), label: `${language(l)}: ${state(text)}` }] : []
  })
  return (
    <>
      <span>
        {written.map((w, i) => (
          <span key={w.l} title={w.label} aria-label={w.label}>
            {i > 0 && " · "}
            {w.code}
          </span>
        ))}
      </span>
      {written
        .filter((w) => w.text.outdated)
        .map((w) => (
          <span key={w.l}>
            {" "}
            <Pill tone="warn">
              <Trans>{w.code} out of date</Trans>
            </Pill>
          </span>
        ))}
    </>
  )
}

export function ArticleTable({
  center,
  collections,
  list,
  stats,
  bulk,
  days,
  sort,
}: {
  center: HelpCenter
  collections: HelpCollection[]
  list: Rows<HelpArticleSummary>
  stats: { get: (id: string) => Stat | undefined; complete: boolean }
  bulk?: React.ReactNode
  days: number
  sort?: (key: "article" | "reads") => ListColumn<HelpArticleSummary>["sort"]
}) {
  const { t, i18n } = useLingui()
  const prefer = [i18n.locale, center.default_locale]
  const number = new Intl.NumberFormat(i18n.locale)
  const many = center.locales.length > 1
  const own = (a: HelpArticleSummary) => a.translations.find((x) => x.locale === center.default_locale)
  const counted = (a: HelpArticleSummary) => own(a)?.state !== "draft" && (!!stats.get(a.id) || stats.complete)
  const titleOf = (a: HelpArticleSummary) => articleTitle(a, ...prefer) || t`Untitled`
  const columns: ListColumn<HelpArticleSummary>[] = [
    {
      key: "article",
      head: t`Article`,
      width: "minmax(240px,2.4fr)",
      main: true,
      sort: sort?.("article"),
      cell: (a) => {
        const c = collections.find((x) => x.id === a.collection_id)
        return (
          <span className="y-col">
            <span className="y-row">
              <span dir="auto" className="y-b5 y-el">
                {titleOf(a)}
              </span>
              {a.visibility === "internal" && (
                <Pill>
                  <Trans>Internal</Trans>
                </Pill>
              )}
            </span>
            {c && (
              <small dir="auto" className="y-s13 y-q y-el">
                {collectionName(c, ...prefer)}
              </small>
            )}
          </span>
        )
      },
    },
    ...(many
      ? [
          {
            key: "languages",
            head: t`Languages`,
            width: "140px",
            from: "md" as const,
            cell: (a: HelpArticleSummary) => <Languages a={a} locales={center.locales} />,
          },
        ]
      : []),
    {
      key: "state",
      head: t`Status`,
      width: "110px",
      end: true,
      cell: (a) => {
        const text = own(a)
        return text && <TextState state={text.state} />
      },
    },
    {
      key: "reads",
      head: t`Reads, ${days} days`,
      width: "130px",
      sort: sort?.("reads"),
      num: true,
      from: "md",
      phone: false,
      cell: (a) => (counted(a) ? number.format(stats.get(a.id)?.views ?? 0) : "–"),
    },
    {
      key: "updated",
      head: t`Updated`,
      width: "120px",
      phone: false,
      cell: (a) => formatRelative(a.updated_at, i18n.locale),
    },
  ]
  return (
    <ListTable
      label={list.title}
      columns={columns}
      rows={list.rows}
      rowKey={(a) => a.id}
      to={list.to}
      name={titleOf}
      selection={list.selection}
      cursorId={list.cursorId}
      bulk={bulk}
    />
  )
}
