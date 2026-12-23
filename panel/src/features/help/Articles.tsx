import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useEffect, useRef } from "react"

import { ListError } from "@/components/ListError"
import { ListEmpty, ListFrame, ListSearch, ListTable, ListTabs, ListTools } from "@/components/List"
import { ListColumnsButton, ListPager, useHiddenColumns, usePager } from "@/components/ListControls"
import { Button } from "@/components/ui/button"
import { ArticleBulk, nameArticle } from "@/features/help/ArticleBulk"
import { ArticleTable } from "@/features/help/ArticleTable"
import { useHelpArticles } from "@/features/help/articleQueries"
import { articleTitle, collectionName } from "@/features/help/text"
import { ANY, PickChips, PickFilter, type FilterField } from "@/features/public/ListFilter"
import { useListSort } from "@/features/public/listSort"
import { useBulkRun } from "@/features/public/useBulkRun"
import { useGo } from "@/features/public/useGo"
import { useAddress } from "@/hooks/use-address"
import { useDebounced } from "@/hooks/use-debounced"
import { useRows } from "@/hooks/use-rows"
import type { HelpArticleSummary, HelpCenter, HelpCollection, HelpReport } from "@/lib/api"
import { usePageActions } from "@/lib/pageActions"

type State = "draft" | "published" | "changed"

function orderOf(collections: HelpCollection[]) {
  const sorted = collections.toSorted((a, b) => a.position - b.position)
  const tops = sorted.filter((c) => !c.parent_id || !collections.some((p) => p.id === c.parent_id))
  const ids = tops.flatMap((top) => [top.id, ...sorted.filter((c) => c.parent_id === top.id).map((c) => c.id)])
  return (a: HelpArticleSummary) => {
    const i = a.collection_id ? ids.indexOf(a.collection_id) : -1
    return i < 0 ? ids.length : i
  }
}

export function Articles({
  center,
  collections,
  create,
  report,
}: {
  center: HelpCenter
  collections: HelpCollection[]
  create: React.ReactNode
  report?: HelpReport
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
  const state: State | undefined = asked === "draft" || asked === "published" || asked === "changed" ? asked : undefined
  const readers = params.get("readers")
  const visibility = readers === "public" || readers === "internal" ? readers : undefined
  const collection = params.get("collection") ?? ""
  const articles = useHelpArticles(center.id, {
    q: needle || undefined,
    collection_id: collection || undefined,
    locale: state && main,
    state,
    visibility,
  })
  const sort = useListSort(["article", "reads"], { reads: "desc" })
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = articles
  useEffect(() => {
    if (sort.key && hasNextPage && !isFetchingNextPage) void fetchNextPage()
  }, [sort.key, hasNextPage, isFetchingNextPage, fetchNextPage])
  const rank = orderOf(collections)
  const grouped = !needle && !collection && collections.length > 0
  const loaded = articles.data?.pages.flatMap((p) => p.items) ?? []
  const stats = new Map([...(report?.most_down ?? []), ...(report?.top_articles ?? [])].map((r) => [r.article_id, r]))
  const titleOf = (a: HelpArticleSummary) => articleTitle(a, ...prefer)
  const by =
    sort.key === "article"
      ? (a: HelpArticleSummary, b: HelpArticleSummary) => titleOf(a).localeCompare(titleOf(b), i18n.locale)
      : sort.key === "reads"
        ? (a: HelpArticleSummary, b: HelpArticleSummary) =>
            (stats.get(a.id)?.views ?? -1) - (stats.get(b.id)?.views ?? -1)
        : undefined
  const items = by
    ? loaded.toSorted((a, b) => (sort.desc ? by(b, a) : by(a, b)))
    : grouped
      ? loaded.toSorted((a, b) => rank(a) - rank(b) || a.position - b.position)
      : loaded
  const complete = !!report && report.top_articles.length < 20
  const [hidden, setHidden] = useHiddenColumns("help-articles", ["helpful", "conversations"])
  const scope = `${center.id}|${needle}|${state}|${visibility}|${collection}|${sort.key}|${sort.desc}`
  const pager = usePager(items, {
    more: articles.hasNextPage,
    loadMore: () => void articles.fetchNextPage(),
    scope,
  })
  const list = useRows({
    title: t`Articles`,
    rows: pager.rows,
    scope: `${scope}|${pager.page}`,
    selectable: () => true,
    to: (a) => at(`/knowledge/${center.id}/articles/${a.id}`, { locale: main }),
  })
  const run = useBulkRun(nameArticle(items, ...prefer), list.selection)
  const search = t`Search articles`
  usePageActions({
    title: t`Articles`,
    actions: [{ id: "help-search", label: search, run: () => input.current?.focus() }],
  })
  const narrowed = !!q || !!visibility || !!collection
  const blank = !!articles.data && items.length === 0 && !narrowed
  const { articles: all, published_articles: published } = center.counts
  const pick = (v: string) => set({ state: v === ANY ? "" : v })
  const fields: FilterField[] = [
    {
      key: "readers",
      label: t`Who can read this`,
      value: visibility ?? ANY,
      options: [
        [ANY, t`Public and internal`],
        ["public", t`Public`],
        ["internal", t`Internal`],
      ],
      onChange: (v) => set({ readers: v === ANY ? "" : v }),
    },
    ...(collections.length > 0
      ? [
          {
            key: "collection",
            label: t`Collection`,
            value: collection || ANY,
            options: [
              [ANY, t`Every collection`],
              ...collections.map((c): [string, string] => [c.id, collectionName(c, ...prefer)]),
            ],
            onChange: (v: string) => set({ collection: v === ANY ? "" : v }),
          } satisfies FilterField,
        ]
      : []),
  ]
  const clear = () => set({ q: "", state: "", readers: "", collection: "" })
  return (
    <>
      {run.dialog}
      <ListFrame>
        <ListTabs
          label={t`Status`}
          current={state ?? ANY}
          tabs={[
            { key: ANY, label: t`All`, count: all, onPick: () => pick(ANY) },
            { key: "published", label: t`Published`, count: published, onPick: () => pick("published") },
            { key: "draft", label: t`Drafts`, count: all - published, onPick: () => pick("draft") },
            { key: "changed", label: t`Changed`, onPick: () => pick("changed") },
          ]}
        />
        {!blank && (
          <>
            <ListTools>
              <ListSearch input={input} label={search} value={q} onChange={(v) => set({ q: v })} onKey={list.onKey} />
              <PickFilter fields={fields} />
              <ListColumnsButton
                columns={[
                  { key: "helpful", label: t`Helpful` },
                  { key: "conversations", label: t`Conversations` },
                  { key: "updated", label: t`Updated` },
                ]}
                hidden={hidden}
                onChange={setHidden}
              />
            </ListTools>
            <PickChips fields={fields} onClear={clear} />
          </>
        )}
        {articles.error && !articles.data ? (
          <div className="border-t p-4">
            <ListError error={articles.error} onRetry={() => void articles.refetch()} />
          </div>
        ) : articles.isPending ? (
          <ListTable label={t`Articles`} columns={[]} rows={[]} rowKey={String} loading />
        ) : blank ? (
          <ListEmpty
            title={<Trans>No articles in this tab</Trans>}
            text={<Trans>Write the first answer your customers keep asking for.</Trans>}
            action={create}
          />
        ) : items.length === 0 ? (
          <ListEmpty
            title={<Trans>No article matches.</Trans>}
            action={
              <Button variant="outline" onClick={clear}>
                <Trans>Clear the filters</Trans>
              </Button>
            }
          />
        ) : (
          <ArticleTable
            center={center}
            collections={collections}
            list={list}
            stats={{ get: (id) => stats.get(id), complete }}
            hidden={hidden}
            days={report?.days ?? 30}
            sort={sort.head}
            bulk={
              <ArticleBulk
                center={center}
                items={items}
                collections={collections}
                selection={list.selection}
                run={run}
              />
            }
          />
        )}
        {items.length > 0 && (
          <ListPager pager={pager} count={(n) => <Plural value={n} one="# article" other="# articles" />} />
        )}
      </ListFrame>
      {items.length > 0 && !hidden.includes("conversations") && (
        <p className="text-[13px] text-ink-quiet">
          <Trans>
            Reads, helpful and conversations count the last {report?.days ?? 30} days. Conversations are the ones a
            reader started right after reading the article.
          </Trans>
        </p>
      )}
    </>
  )
}
