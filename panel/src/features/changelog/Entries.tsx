import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useEffect, useRef } from "react"

import { ListError } from "@/components/ListError"
import { ListEmpty, ListFrame, ListSearch, ListTable, ListTabs, ListTools } from "@/components/List"
import { ListPager, usePager } from "@/components/ListControls"
import { Button } from "@/components/ui/button"
import { EntryBulk } from "@/features/changelog/EntryBulk"
import { useAllEntries, useEntries } from "@/features/changelog/queries"
import { EntryTable, whenOf as when } from "@/features/changelog/EntryTable"
import { entryTitle, LABELS, useLabelText } from "@/features/changelog/text"
import { ANY, PickChips, PickFilter, type FilterField } from "@/features/public/ListFilter"
import { useListSort } from "@/features/public/listSort"
import { useBulkRun } from "@/features/public/useBulkRun"
import { useGo } from "@/features/public/useGo"
import { useAddress } from "@/hooks/use-address"
import { useRows } from "@/hooks/use-rows"
import type { Changelog, ChangelogEntrySummary } from "@/lib/api"
import { useLanguageName } from "@/lib/format"
import { usePageActions } from "@/lib/pageActions"

const STATES = ["draft", "scheduled", "published"] as const

export function Entries({ changelogs, create }: { changelogs: Changelog[]; create: React.ReactNode }) {
  const { t, i18n } = useLingui()
  const { params, set } = useAddress()
  const { at } = useGo()
  const language = useLanguageName()
  const labelText = useLabelText()
  const input = useRef<HTMLInputElement>(null)
  const state = STATES.find((s) => s === params.get("state"))
  const label = LABELS.find((l) => l === params.get("label"))
  const locale = params.get("locale") ?? ""
  const q = params.get("q") ?? ""
  const needle = q.trim().toLowerCase()
  const filters = { state, label }
  const one = changelogs.length === 1 ? changelogs[0].id : ""
  const single = useEntries(one, filters)
  const merged = useAllEntries(one ? [] : changelogs.map((c) => c.id), filters)
  const loading = one ? single.isPending : merged.isPending
  const error = one ? single.error : merged.error
  const items = one ? (single.data?.pages.flatMap((p) => p.items) ?? []) : merged.data
  const logOf = (e: ChangelogEntrySummary) => changelogs.find((c) => c.id === e.changelog_id)
  const main = (e: ChangelogEntrySummary) => logOf(e)?.default_locale ?? ""
  const titleOf = (e: ChangelogEntrySummary) => entryTitle(e.translations, i18n.locale, main(e))
  const sort = useListSort(["post"])
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = single
  useEffect(() => {
    if (sort.key && hasNextPage && !isFetchingNextPage) void fetchNextPage()
  }, [sort.key, hasNextPage, isFetchingNextPage, fetchNextPage])
  const byTitle = (a: ChangelogEntrySummary, b: ChangelogEntrySummary) =>
    titleOf(a).localeCompare(titleOf(b), i18n.locale)
  const rows = items
    .filter((e) => !locale || e.translations.some((x) => x.locale === locale))
    .filter((e) => !needle || e.translations.some((x) => x.title.toLowerCase().includes(needle)))
    .toSorted((a, b) => (sort.key ? (sort.desc ? byTitle(b, a) : byTitle(a, b)) : when(b).localeCompare(when(a))))
  const to = (e: ChangelogEntrySummary) => at(`/updates/${e.changelog_id}/entries/${e.id}`, { locale: main(e) })
  const scope = `${one}|${state}|${label}|${locale}|${needle}|${sort.key}|${sort.desc}`
  const pager = usePager(rows, {
    more: !!one && single.hasNextPage,
    loadMore: () => void single.fetchNextPage(),
    scope,
  })
  const list = useRows({
    title: t`Updates`,
    rows: pager.rows,
    to,
    scope: `${scope}|${pager.page}`,
    selectable: () => true,
  })
  const run = useBulkRun((id) => {
    const e = items.find((x) => x.id === id)
    return e && titleOf(e)
  }, list.selection)
  const search = t`Search posts`
  usePageActions({
    title: t`Updates`,
    actions: [{ id: "updates-search", label: search, run: () => input.current?.focus() }],
  })
  const locales = [...new Set(changelogs.flatMap((c) => c.locales))]
  const narrowed = !!(needle || label || locale)
  const blank = !loading && !error && items.length === 0 && !narrowed
  const counts = changelogs.reduce(
    (n, c) => ({
      all: n.all + c.counts.entries,
      published: n.published + c.counts.published,
      scheduled: n.scheduled + c.counts.scheduled,
    }),
    { all: 0, published: 0, scheduled: 0 }
  )
  const pick = (v: string) => set({ state: v === ANY ? "" : v })
  const fields: FilterField[] = [
    {
      key: "label",
      label: t`Label`,
      value: label ?? ANY,
      options: [[ANY, t`All labels`], ...LABELS.map((l): [string, string] => [l, labelText[l]])],
      onChange: (v) => set({ label: v === ANY ? "" : v }),
    },
    ...(locales.length > 1
      ? [
          {
            key: "locale",
            label: t`Language`,
            value: locale || ANY,
            options: [[ANY, t`All languages`], ...locales.map((l): [string, string] => [l, language(l)])],
            onChange: (v: string) => set({ locale: v === ANY ? "" : v }),
          } satisfies FilterField,
        ]
      : []),
  ]
  const clear = () => set({ q: "", state: "", label: "", locale: "" })
  return (
    <>
      {run.dialog}
      <ListFrame>
        <ListTabs
          label={t`Status`}
          current={state ?? ANY}
          tabs={[
            { key: ANY, label: t`All`, count: counts.all, onPick: () => pick(ANY) },
            {
              key: "published",
              label: t`Published`,
              count: counts.published,
              onPick: () => pick("published"),
            },
            { key: "scheduled", label: t`Scheduled`, count: counts.scheduled, onPick: () => pick("scheduled") },
            {
              key: "draft",
              label: t`Drafts`,
              count: counts.all - counts.published - counts.scheduled,
              onPick: () => pick("draft"),
            },
          ]}
        />
        {!blank && (
          <>
            <ListTools>
              <ListSearch input={input} label={search} value={q} onChange={(v) => set({ q: v })} onKey={list.onKey} />
              <PickFilter fields={fields} />
            </ListTools>
            <PickChips fields={fields} onClear={clear} />
          </>
        )}
        {error && items.length === 0 ? (
          <div className="border-t p-4">
            <ListError error={error} onRetry={() => void single.refetch()} />
          </div>
        ) : loading ? (
          <ListTable label={t`Updates`} columns={[]} rows={[]} rowKey={String} loading />
        ) : blank ? (
          <ListEmpty
            title={<Trans>No updates in this tab</Trans>}
            text={<Trans>The news you publish is listed here.</Trans>}
            action={create}
          />
        ) : rows.length === 0 ? (
          <ListEmpty
            title={<Trans>No post matches.</Trans>}
            action={
              <Button variant="outline" onClick={clear}>
                <Trans>Clear the filters</Trans>
              </Button>
            }
          />
        ) : (
          <EntryTable
            list={list}
            changelogs={changelogs}
            sort={sort.head("post")}
            bulk={
              <EntryBulk
                rows={rows}
                mayPublish={changelogs.some((c) => c.can_publish)}
                selection={list.selection}
                run={run}
              />
            }
          />
        )}
        {rows.length > 0 && (
          <ListPager pager={pager} count={(n) => <Plural value={n} one="# post" other="# posts" />} />
        )}
      </ListFrame>
    </>
  )
}
