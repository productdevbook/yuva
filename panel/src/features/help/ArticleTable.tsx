import { Trans, useLingui } from "@lingui/react/macro"

import { ListTable, type ListColumn } from "@/components/List"
import { Pill } from "@/components/Pill"
import { articleTitle, collectionName } from "@/features/help/text"
import { Helpful } from "@/features/public/Helpful"
import { TextState, useTextState } from "@/features/public/writing/states"
import type { Rows } from "@/hooks/use-rows"
import type { HelpArticleSummary, HelpCenter, HelpCollection, HelpReport } from "@/lib/api"
import { formatRelative, useLanguageName } from "@/lib/format"
import { cn } from "@/lib/utils"

type Stat = HelpReport["top_articles"][number]

function Languages({ a, locales }: { a: HelpArticleSummary; locales: string[] }) {
  const language = useLanguageName()
  const state = useTextState()
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
      {locales.map((l, i) => {
        const text = a.translations.find((x) => x.locale === l)
        const label = `${language(l)}: ${state(text)}`
        const code = l.split("-")[0].toUpperCase()
        return (
          <span key={l} title={label} aria-label={label} className="inline-flex items-center gap-1.5">
            {i > 0 && (
              <span aria-hidden className="text-ink-quiet">
                ·
              </span>
            )}
            {text?.outdated ? (
              <Pill tone="warn">{code}</Pill>
            ) : (
              <span className={cn(!text && "text-ink-quiet line-through")}>{code}</span>
            )}
          </span>
        )
      })}
    </span>
  )
}

export function ArticleTable({
  center,
  collections,
  list,
  stats,
  bulk,
  hidden,
  days,
  sort,
}: {
  center: HelpCenter
  collections: HelpCollection[]
  list: Rows<HelpArticleSummary>
  stats: { get: (id: string) => Stat | undefined; complete: boolean }
  bulk?: React.ReactNode
  hidden?: string[]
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
      width: "minmax(240px,2fr)",
      main: true,
      sort: sort?.("article"),
      cell: (a) => {
        const c = collections.find((x) => x.id === a.collection_id)
        return (
          <span className="flex min-w-0 flex-col">
            <span className="flex min-w-0 items-center gap-2">
              <span dir="auto" className="truncate font-medium">
                {titleOf(a)}
              </span>
              {a.visibility === "internal" && (
                <Pill>
                  <Trans>Internal</Trans>
                </Pill>
              )}
            </span>
            {c && (
              <span dir="auto" className="truncate text-[13px] text-ink-quiet">
                {collectionName(c, ...prefer)}
              </span>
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
            width: "minmax(96px,0.8fr)",
            from: "md" as const,
            phone: false as const,
            cell: (a: HelpArticleSummary) => <Languages a={a} locales={center.locales} />,
          },
        ]
      : []),
    {
      key: "state",
      head: t`Status`,
      width: "minmax(110px,0.8fr)",
      end: true,
      cell: (a) => {
        const text = own(a)
        return text && <TextState state={text.state} />
      },
    },
    {
      key: "reads",
      head: t`Reads, ${days} days`,
      width: "minmax(96px,0.6fr)",
      sort: sort?.("reads"),
      num: true,
      from: "md",
      phone: false,
      cell: (a) => (counted(a) ? number.format(stats.get(a.id)?.views ?? 0) : "—"),
    },
    {
      key: "helpful",
      head: t`Helpful`,
      width: "minmax(72px,0.5fr)",
      num: true,
      from: "xl",
      phone: false,
      cell: (a) => {
        const s = stats.get(a.id)
        return counted(a) ? <Helpful up={s?.helpful_up ?? 0} down={s?.helpful_down ?? 0} /> : "—"
      },
    },
    {
      key: "conversations",
      head: t`Conversations`,
      width: "minmax(96px,0.6fr)",
      num: true,
      from: "xl",
      phone: false,
      cell: (a) => {
        const n = stats.get(a.id)?.conversations ?? 0
        return counted(a) ? <span className={cn(n >= 10 && "font-medium text-late")}>{number.format(n)}</span> : "—"
      },
    },
    {
      key: "updated",
      head: t`Updated`,
      width: "minmax(96px,0.7fr)",
      phone: false,
      cell: (a) => <span className="text-ink-quiet">{formatRelative(a.updated_at, i18n.locale)}</span>,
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
      hidden={hidden}
    />
  )
}
