import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { BookOpenIcon } from "lucide-react"
import { useState } from "react"
import { useNavigate } from "react-router"

import { EmptyView } from "@/components/common/EmptyView"
import { FormGrid, FormPage } from "@/components/common/FormPage"
import { GroupHeader } from "@/components/common/GroupHeader"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { SHORTCUTS } from "@/components/common/ShortcutSheet"
import { formatDateTime, formatShort } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useClosedGroups } from "@/features/broadcasts/BroadcastsFrame"
import { ArticleBulkBar } from "@/features/help/Bulk"
import {
  articleLink,
  useCreateArticle,
  useHelpArticles,
  useHelpCollections,
  useHelpReport,
} from "@/features/help/queries"
import { articleTitle, collectionName, ErrorLine, useLocaleName, useStateText } from "@/features/help/text"
import { useListCursor } from "@/features/inbox/listCursor"
import { ChoiceSelect, Field } from "@/components/common/FormParts"
import { useDebounced } from "@/hooks/use-debounced"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useSelection } from "@/hooks/use-selection"
import type { HelpArticleSummary, HelpCenter, HelpCollection, HelpReportArticle, HelpTranslationState } from "@/lib/api"
import type { HelpArticleFilters } from "@/lib/keys"
import { cn } from "@/lib/utils"

export function NewArticleForm({
  center,
  collections,
  collectionId,
  initialTitle = "",
  onClose,
}: {
  center: HelpCenter
  collections: HelpCollection[]
  collectionId: string
  initialTitle?: string
  onClose: () => void
}) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const localeName = useLocaleName()
  const create = useCreateArticle(center.id)
  const [title, setTitle] = useState(initialTitle)
  const [locale, setLocale] = useState(center.default_locale)
  const [collection, setCollection] = useState(collectionId)
  const ok = title.trim().length >= 3
  const prefer = [center.default_locale]
  return (
    <FormPage
      inline
      title={<Trans>New article</Trans>}
      description={
        <Trans>Start with a title. You write the text next, and it stays a draft until it is published.</Trans>
      }
      submit={<Trans>Create article</Trans>}
      ready={ok}
      busy={create.isPending}
      error={create.error}
      onCancel={onClose}
      onSubmit={() =>
        create.mutate(
          { locale, title: title.trim(), collection_id: collection || undefined },
          { onSuccess: (a) => navigate(articleLink(center.id, a.id, locale)) }
        )
      }
      testId="new-article-form"
    >
      <Field label={<Trans>Title</Trans>} htmlFor="new-article-title" hint={<Trans>At least 3 characters.</Trans>}>
        <Input
          id="new-article-title"
          value={title}
          maxLength={200}
          autoFocus
          required
          placeholder={t`How do I reset my password?`}
          onChange={(e) => setTitle(e.target.value)}
          data-testid="new-article-title"
        />
      </Field>
      <FormGrid>
        <Field label={<Trans>Language</Trans>} htmlFor="new-article-locale">
          <ChoiceSelect
            id="new-article-locale"
            value={locale}
            onChange={setLocale}
            options={center.locales.map((l) => [l, localeName(l)] as const)}
            label={t`Language`}
          />
        </Field>
        <Field label={<Trans>Collection</Trans>} htmlFor="new-article-collection">
          <ChoiceSelect
            id="new-article-collection"
            value={collection}
            onChange={setCollection}
            options={[
              ["", t`No collection`] as const,
              ...collections.map((c) => [c.id, collectionName(c, ...prefer)] as const),
            ]}
            label={t`Collection`}
          />
        </Field>
      </FormGrid>
    </FormPage>
  )
}

const STATE_TONE: Record<HelpTranslationState | "missing", string> = {
  published: "bg-ok",
  changed: "bg-warn",
  draft: "border-thin border-muted-foreground",
  missing: "border border-dashed border-muted-foreground",
}

function StateMark({ state }: { state?: HelpTranslationState }) {
  return <span aria-hidden className={cn("size-2 rounded-full", STATE_TONE[state ?? "missing"])} />
}

const LANG_CHIP =
  "inline-flex h-5 items-center rounded-md px-1.5 text-tiny font-medium uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring"

function Locales({ a, center }: { a: HelpArticleSummary; center: HelpCenter }) {
  const { t } = useLingui()
  const name = useLocaleName()
  const stateText = useStateText()
  return (
    <span className="flex min-w-0 items-center gap-1" data-testid="help-article-locales">
      {center.locales.map((l) => {
        const tr = a.translations.find((x) => x.locale === l)
        const label = tr
          ? `${name(l)}: ${stateText[tr.state]}${tr.outdated ? `, ${t`out of date`}` : ""}`
          : `${name(l)}: ${t`Not written`}`
        return (
          <span
            key={l}
            title={label}
            aria-label={label}
            className={cn(
              LANG_CHIP,
              !tr
                ? "border border-dashed border-hairline text-muted-foreground"
                : tr.outdated
                  ? "bg-warn/15 text-warn"
                  : "bg-muted text-muted-foreground"
            )}
            data-testid={`help-locale-${l}`}
          >
            {l}
          </span>
        )
      })}
    </span>
  )
}

export type ArticleState = "" | "published" | "draft"
type Group = HelpTranslationState | "missing"
const GROUPS: Group[] = ["changed", "draft", "published", "missing"]

function ArticleRow({
  a,
  center,
  collection,
  stats,
  complete,
  cursor,
  checked,
  selecting,
  onToggle,
  onOpen,
}: {
  a: HelpArticleSummary
  center: HelpCenter
  collection?: string
  stats?: HelpReportArticle
  complete: boolean
  cursor: boolean
  checked: boolean
  selecting: boolean
  onToggle: (range: boolean) => void
  onOpen: () => void
}) {
  const { i18n } = useLingui()
  const prefer = [i18n.locale, center.default_locale]
  const title = articleTitle(a, ...prefer)
  const views = stats ? stats.views : complete ? 0 : undefined
  const state = a.translations.find((x) => x.locale === center.default_locale)?.state
  const text = useStateText()
  return (
    <ListRow
      onClick={onOpen}
      rowId={a.id}
      cursor={cursor}
      check={{ checked, selecting, name: title, onToggle }}
      testId="help-article-row"
      icon={<StateMark state={state} />}
      title={title}
      secondary={collection}
      labels={
        <>
          <span className="sr-only" data-testid="help-article-state">
            {state ? text[state] : ""}
          </span>
          {center.locales.length > 1 && <Locales a={a} center={center} />}
        </>
      }
      meta={
        views !== undefined && (
          <span className="tabular-nums">{plural(views, { one: "# view", other: "# views" })}</span>
        )
      }
      date={
        <time dateTime={a.updated_at} title={formatDateTime(a.updated_at, i18n.locale)}>
          {formatShort(a.updated_at, i18n.locale)}
        </time>
      }
    />
  )
}

export function ArticlesTab({
  center,
  state,
  collection,
  q,
  active,
  scroller,
  onClear,
}: {
  center: HelpCenter
  state: ArticleState
  collection: string
  q: string
  active: boolean
  scroller: React.RefObject<HTMLDivElement | null>
  onClear?: () => void
}) {
  const { t, i18n } = useLingui()
  const navigate = useNavigate()
  const stateText = useStateText()
  const report = useHelpReport(center.id, 7).data
  const debounced = useDebounced(q.trim(), 300)
  const cols = useHelpCollections(center.id).data ?? []
  const [closed, toggleGroup] = useClosedGroups()
  const filters: HelpArticleFilters = {
    q: debounced || undefined,
    collection_id: collection || undefined,
    locale: state ? center.default_locale : undefined,
    state: state || undefined,
  }
  const articles = useHelpArticles(center.id, filters)
  const items = articles.data?.pages.flatMap((p) => p.items) ?? []
  const prefer = [i18n.locale, center.default_locale]
  const groupOf = (a: HelpArticleSummary): Group =>
    a.translations.find((x) => x.locale === center.default_locale)?.state ?? "missing"
  const groups = GROUPS.map((g) => ({ key: g, rows: items.filter((a) => groupOf(a) === g) })).filter(
    (g) => g.rows.length > 0
  )
  const grouped = groups.length > 1
  const rows = groups.flatMap((g) => (grouped && closed.has(g.key) ? [] : g.rows))
  const scope = JSON.stringify(filters)
  const selection = useSelection(
    rows.map((a) => a.id),
    scope
  )
  const selecting = selection.selecting || selection.count > 0
  const open = (id: string) => navigate(articleLink(center.id, id, center.default_locale))
  const { cursorId } = useListCursor(rows, null, open, active, scroller, true, true)
  useHotkeys(
    {
      [SHORTCUTS.select]: () => cursorId && selection.toggle(cursorId),
      ...(selection.selecting ? { Escape: selection.stop } : {}),
    },
    active
  )

  const stats = new Map<string, HelpReportArticle>()
  for (const r of [...(report?.most_down ?? []), ...(report?.top_articles ?? [])]) stats.set(r.article_id, r)
  const complete = !!report && report.top_articles.length < 20
  const collectionOf = (a: HelpArticleSummary) => {
    const c = cols.find((x) => x.id === a.collection_id)
    return c ? collectionName(c, ...prefer) : undefined
  }
  const names: Record<Group, string> = { ...stateText, missing: t`Not written` }

  return (
    <div className="flex min-w-0 flex-1 flex-col" data-testid="help-articles">
      {articles.isPending ? (
        <div aria-busy>
          <ListSkeleton />
        </div>
      ) : articles.error && items.length === 0 ? (
        <EmptyView
          title={<ErrorLine error={articles.error} />}
          action={
            <Button variant="line" size="bar" onClick={() => void articles.refetch()}>
              <Trans>Try again</Trans>
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyView
          look="hero"
          icon={<BookOpenIcon aria-hidden className="size-6.5 text-faint" />}
          testId="help-articles-empty"
          title={
            debounced || collection ? (
              <Trans>No article matches.</Trans>
            ) : state === "draft" ? (
              <Trans>No drafts.</Trans>
            ) : (
              <Trans>No articles yet</Trans>
            )
          }
          text={
            debounced || collection ? undefined : state === "draft" ? (
              <Trans>Everything written is published.</Trans>
            ) : (
              <Trans>Write the first answer your customers keep asking for.</Trans>
            )
          }
          action={
            onClear && (
              <Button variant="line" size="bar" onClick={onClear} data-testid="help-clear">
                <Trans>Clear filters</Trans>
              </Button>
            )
          }
        />
      ) : (
        <>
          <SelectAllRow selection={selection} total={rows.length} label={t`Select all`}>
            <Trans>Select all</Trans>
          </SelectAllRow>
          <ul className="m-0 flex list-none flex-col p-0" data-testid="list">
            {groups.map((g) => (
              <li key={g.key} className="flex flex-col" data-testid="list-group">
                {grouped && (
                  <GroupHeader
                    name={names[g.key]}
                    count={g.rows.length}
                    icon={<StateMark state={g.key === "missing" ? undefined : g.key} />}
                    open={!closed.has(g.key)}
                    onToggle={() => toggleGroup(g.key)}
                    testId={`group-${g.key}`}
                  />
                )}
                {!(grouped && closed.has(g.key)) && (
                  <ul className="m-0 flex list-none flex-col p-0">
                    {g.rows.map((a) => (
                      <ArticleRow
                        key={a.id}
                        a={a}
                        center={center}
                        collection={collectionOf(a)}
                        stats={stats.get(a.id)}
                        complete={complete}
                        cursor={a.id === cursorId}
                        checked={selection.has(a.id)}
                        selecting={selecting}
                        onToggle={(range) => selection.toggle(a.id, range)}
                        onOpen={() => (selection.count > 0 ? selection.toggle(a.id) : open(a.id))}
                      />
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {articles.hasNextPage && (
        <div className="px-4 py-3">
          <Button
            variant="line"
            size="bar"
            disabled={articles.isFetchingNextPage}
            onClick={() => void articles.fetchNextPage()}
          >
            <Trans>Load more</Trans>
          </Button>
        </div>
      )}
      <ArticleBulkBar center={center} items={items} cols={cols} selection={selection} />
    </div>
  )
}
