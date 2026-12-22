import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { BookOpenIcon } from "lucide-react"
import { useRef } from "react"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { PickSelect } from "@/components/PickSelect"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SearchField } from "@/components/SearchField"
import { Button } from "@/components/ui/button"
import { ArticleBulk, nameArticle } from "@/features/help/ArticleBulk"
import { ArticleTable } from "@/features/help/ArticleTable"
import { useHelpArticles } from "@/features/help/articleQueries"
import { collectionName } from "@/features/help/text"
import { MoreButton } from "@/features/inbox/MoreButton"
import { Box } from "@/features/public/Box"
import { useBulkRun } from "@/features/public/useBulkRun"
import { useGo } from "@/features/public/useGo"
import { ViewTabs } from "@/features/public/ViewTabs"
import { useAddress } from "@/hooks/use-address"
import { useDebounced } from "@/hooks/use-debounced"
import { useRows } from "@/hooks/use-rows"
import type { HelpArticleSummary, HelpCenter, HelpCollection, HelpReport } from "@/lib/api"
import { usePageActions } from "@/lib/pageActions"

const ANY = "any"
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
  const rank = orderOf(collections)
  const grouped = !needle && !collection && collections.length > 0
  const loaded = articles.data?.pages.flatMap((p) => p.items) ?? []
  const items = grouped ? loaded.toSorted((a, b) => rank(a) - rank(b) || a.position - b.position) : loaded
  const stats = new Map([...(report?.most_down ?? []), ...(report?.top_articles ?? [])].map((r) => [r.article_id, r]))
  const complete = !!report && report.top_articles.length < 20
  const list = useRows({
    title: t`Articles`,
    rows: items,
    scope: `${center.id}|${needle}|${state}|${visibility}|${collection}`,
    selectable: () => true,
    to: (a) => at(`/knowledge/${center.id}/articles/${a.id}`, { locale: main }),
  })
  const run = useBulkRun(nameArticle(items, ...prefer), list.selection)
  const search = t`Search articles`
  usePageActions({
    title: t`Articles`,
    actions: [{ id: "help-search", label: search, run: () => input.current?.focus() }],
  })
  const narrowed = !!q || !!state || !!visibility || !!collection
  const blank = !!articles.data && items.length === 0 && !narrowed
  const { articles: all, published_articles: published } = center.counts
  if (articles.error && !articles.data)
    return <ListError error={articles.error} onRetry={() => void articles.refetch()} />
  if (articles.isPending) return <RowSkeletons />
  if (blank)
    return (
      <EmptyPage
        icon={<BookOpenIcon />}
        title={<Trans>No articles yet</Trans>}
        text={<Trans>Write the first answer your customers keep asking for.</Trans>}
        action={create}
      />
    )
  return (
    <>
      {list.selection.count > 0 ? (
        <ArticleBulk center={center} items={items} collections={collections} selection={list.selection} run={run} />
      ) : (
        <div className="relative">
          <SearchField input={input} label={search} value={q} onChange={(v) => set({ q: v })} onKey={list.onKey} />
          <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground max-sm:hidden">
            {!q && <Plural value={all} one="# article" other="# articles" />}
          </span>
        </div>
      )}
      {run.dialog}
      <Box
        bar={
          <ViewTabs
            label={t`Status`}
            value={state ?? ANY}
            onChange={(v) => set({ state: v === ANY ? "" : v })}
            views={[
              [ANY, t`All`, all],
              ["published", t`Published`, published],
              ["draft", t`Drafts`, all - published],
              ["changed", t`Changed`],
            ]}
          />
        }
        side={
          <>
            <div className="w-44">
              <PickSelect
                label={t`Who can read this`}
                value={visibility ?? ANY}
                options={[
                  [ANY, t`Public and internal`],
                  ["public", t`Public`],
                  ["internal", t`Internal`],
                ]}
                onChange={(v) => set({ readers: v === ANY ? "" : v })}
              />
            </div>
            {collections.length > 0 && (
              <div className="w-44">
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
          </>
        }
        foot={
          <Trans>
            Reads, helpful and conversations count the last {report?.days ?? 30} days. Conversations are the ones a
            reader started right after reading the article.
          </Trans>
        }
      >
        {items.length === 0 ? (
          <EmptyPage
            title={<Trans>No article matches.</Trans>}
            action={
              <Button variant="outline" onClick={() => set({ q: "", state: "", readers: "", collection: "" })}>
                <Trans>Clear the filters</Trans>
              </Button>
            }
          />
        ) : (
          <ArticleTable
            center={center}
            collections={collections}
            list={list}
            grouped={grouped}
            stats={{ get: (id) => stats.get(id), complete }}
          />
        )}
      </Box>
      <MoreButton query={articles} />
    </>
  )
}
