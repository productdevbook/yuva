import { Trans, useLingui } from "@lingui/react/macro"
import { BookOpenIcon } from "lucide-react"
import { useRef } from "react"

import { Choices } from "@/components/Choices"
import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { PickSelect } from "@/components/PickSelect"
import { RowSkeletons } from "@/components/RowSkeletons"
import { RowTable } from "@/components/RowTable"
import { ScopeChip } from "@/components/ScopeChip"
import { SearchField } from "@/components/SearchField"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ArticleBulk, nameArticle } from "@/features/help/ArticleBulk"
import { useHelpReport } from "@/features/help/centerQueries"
import { useHelpArticles } from "@/features/help/articleQueries"
import { articleTitle, collectionName } from "@/features/help/text"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useBulkRun } from "@/features/public/useBulkRun"
import { useGo } from "@/features/public/useGo"
import { TextState, useTextState } from "@/features/public/writing/states"
import { useAddress } from "@/hooks/use-address"
import { useDebounced } from "@/hooks/use-debounced"
import { useRows } from "@/hooks/use-rows"
import type { HelpArticleSummary, HelpCenter, HelpCollection } from "@/lib/api"
import { formatRelative, useLanguageName } from "@/lib/format"
import { usePageActions } from "@/lib/pageActions"

const ANY = "any"

function Languages({ a, locales }: { a: HelpArticleSummary; locales: string[] }) {
  const language = useLanguageName()
  const state = useTextState()
  return (
    <span className="flex gap-1">
      {locales.map((l) => {
        const text = a.translations.find((x) => x.locale === l)
        const label = `${language(l)}: ${state(text)}`
        return (
          <Badge
            key={l}
            variant={!text || text.outdated ? "outline" : "secondary"}
            title={label}
            aria-label={label}
            className={text ? (text.outdated ? "text-warn" : undefined) : "border-dashed text-muted-foreground"}
          >
            {l}
          </Badge>
        )
      })}
    </span>
  )
}

export function Articles({
  center,
  collections,
  create,
}: {
  center: HelpCenter
  collections: HelpCollection[]
  create: React.ReactNode
}) {
  const { t, i18n } = useLingui()
  const { params, set } = useAddress()
  const { at } = useGo()
  const input = useRef<HTMLInputElement>(null)
  const main = center.default_locale
  const prefer = [i18n.locale, main]
  const q = params.get("q") ?? ""
  const needle = useDebounced(q.trim(), 300)
  const asked = params.get("state")
  const state = asked === "draft" || asked === "published" ? asked : undefined
  const collection = params.get("collection") ?? ""
  const articles = useHelpArticles(center.id, {
    q: needle || undefined,
    collection_id: collection || undefined,
    locale: state && main,
    state,
  })
  const report = useHelpReport(center.id, 7).data
  const items = articles.data?.pages.flatMap((p) => p.items) ?? []
  const views = new Map(
    [...(report?.most_down ?? []), ...(report?.top_articles ?? [])].map((r) => [r.article_id, r.views])
  )
  const complete = !!report && report.top_articles.length < 20
  const list = useRows({
    title: t`Articles`,
    rows: items,
    scope: `${center.id}|${needle}|${state}|${collection}`,
    selectable: () => true,
    to: (a) => at(`/knowledge/${center.id}/articles/${a.id}`, { locale: main }),
  })
  const run = useBulkRun(nameArticle(items, ...prefer), list.selection)
  const search = t`Search articles`
  usePageActions({
    title: t`Articles`,
    actions: [{ id: "help-search", label: search, run: () => input.current?.focus() }],
  })
  const narrowed = !!q || !!state || !!collection
  const number = new Intl.NumberFormat(i18n.locale)
  const blank = !!articles.data && items.length === 0 && !narrowed
  return (
    <>
      {list.selection.count > 0 ? (
        <ArticleBulk center={center} items={items} collections={collections} selection={list.selection} run={run} />
      ) : (
        !blank && (
          <div className="flex flex-wrap items-center gap-2">
            <SearchField input={input} label={search} value={q} onChange={(v) => set({ q: v })} onKey={list.onKey} />
            <Choices
              label={t`Status`}
              value={state ?? ANY}
              options={[
                [ANY, t`All`],
                ["draft", t`Drafts`],
                ["published", t`Published`],
              ]}
              onChange={(v) => set({ state: v === ANY ? "" : v })}
            />
            {collections.length > 0 && (
              <div className="w-48">
                <PickSelect
                  label={t`Collection`}
                  value={collection || ANY}
                  options={[
                    [ANY, t`Every collection`],
                    ...collections.map((c): [string, string] => [c.id, collectionName(c, ...prefer)]),
                  ]}
                  onChange={(v) => set({ collection: v === ANY ? "" : v })}
                />
              </div>
            )}
            <ScopeChip />
          </div>
        )
      )}
      {run.dialog}
      {articles.error && !articles.data ? (
        <ListError error={articles.error} onRetry={() => void articles.refetch()} />
      ) : articles.isPending ? (
        <RowSkeletons />
      ) : blank ? (
        <EmptyPage
          icon={<BookOpenIcon />}
          title={<Trans>No articles yet</Trans>}
          text={<Trans>Write the first answer your customers keep asking for.</Trans>}
          action={create}
        />
      ) : items.length === 0 ? (
        <EmptyPage
          title={<Trans>No article matches.</Trans>}
          action={
            <Button variant="outline" onClick={() => set({ q: "", state: "", collection: "" })}>
              <Trans>Clear the filters</Trans>
            </Button>
          }
        />
      ) : (
        <RowTable
          list={list}
          head={t`Article`}
          name={(a) => articleTitle(a, ...prefer)}
          about={(a) => {
            const c = collections.find((x) => x.id === a.collection_id)
            return c && collectionName(c, ...prefer)
          }}
          columns={[
            {
              key: "state",
              head: t`Status`,
              text: true,
              cell: (a) => {
                const own = a.translations.find((x) => x.locale === main)
                return own && <TextState state={own.state} />
              },
            },
            ...(center.locales.length > 1
              ? [
                  {
                    key: "languages",
                    head: t`Languages`,
                    text: true,
                    from: "md" as const,
                    cell: (a: HelpArticleSummary) => <Languages a={a} locales={center.locales} />,
                  },
                ]
              : []),
            {
              key: "views",
              head: t`Views, 7 days`,
              from: "md",
              cell: (a) => {
                const n = views.get(a.id) ?? (complete ? 0 : undefined)
                return n !== undefined && number.format(n)
              },
            },
            {
              key: "date",
              head: t`Changed`,
              from: "sm",
              cell: (a) => <span className="text-muted-foreground">{formatRelative(a.updated_at, i18n.locale)}</span>,
            },
          ]}
        />
      )}
      <MoreButton query={articles} />
    </>
  )
}
