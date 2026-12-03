import { Trans, useLingui } from "@lingui/react/macro"
import { MegaphoneIcon, TriangleAlertIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Link, useNavigate } from "react-router"

import { InboxMark } from "@/components/common"
import { FormGrid, FormPage } from "@/components/common/FormPage"
import { EmptyView } from "@/components/common/EmptyView"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { PropertiesPanel, PropertyBody, PropertyGroup, PropertyNote } from "@/components/common/PropertiesPanel"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { ToneChip } from "@/components/common/ToneChip"
import { SHORTCUTS } from "@/components/common/ShortcutSheet"
import { formatShort } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { EntryBulkBar } from "@/features/changelog/Bulk"
import { entryLink, useCreateEntry, useEntries, useEntry } from "@/features/changelog/queries"
import {
  entryTitle,
  ErrorLine,
  LABELS,
  LABEL_TONES,
  useEntryStateText,
  useFailureText,
  useLabelText,
  useTranslationStateText,
} from "@/features/changelog/text"
import { useLocaleName } from "@/features/help/text"
import { useListCursor } from "@/features/inbox/listCursor"
import { ProductTag } from "@/components/common/ProductTag"
import { ChoiceSelect, Field } from "@/components/common/FormParts"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useSelection } from "@/hooks/use-selection"
import type { Changelog, ChangelogEntrySummary, ChangelogLabel, Inbox } from "@/lib/api"
import type { ChangelogEntryFilters } from "@/lib/keys"
import { cn } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

function chipTone(state: string | undefined) {
  if (state === "published") return "bg-ok-wash text-ok"
  if (state === "changed") return "bg-warn-wash text-warn"
  if (state === "draft") return "bg-raise text-fg2"
  return "border border-dashed border-line text-faint"
}

function LocaleChips({ e, changelog }: { e: ChangelogEntrySummary; changelog: Changelog }) {
  const { t } = useLingui()
  const name = useLocaleName()
  const stateText = useTranslationStateText()
  return (
    <span className="flex flex-wrap gap-1" data-testid="entry-locales">
      {changelog.locales.map((l) => {
        const tr = e.translations.find((x) => x.locale === l)
        const label = tr
          ? `${name(l)}: ${stateText[tr.state]}${tr.outdated ? `, ${t`out of date`}` : ""}`
          : `${name(l)}: ${t`not written`}`
        return (
          <Link
            key={l}
            to={entryLink(changelog.id, e.id, l)}
            title={label}
            aria-label={label}
            className={cn(
              "relative z-10 inline-flex h-5 items-center rounded-md border px-1.5 text-tiny leading-none font-semibold tracking-wide uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring",
              chipTone(tr?.state),
              tr?.outdated && "underline decoration-warn decoration-2 underline-offset-2"
            )}
            data-testid={`entry-locale-${l}`}
          >
            {l}
          </Link>
        )
      })}
    </span>
  )
}

export function NewEntryForm({
  changelogs,
  initialId,
  onClose,
}: {
  changelogs: Changelog[]
  initialId?: string
  onClose: () => void
}) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const localeName = useLocaleName()
  const labelText = useLabelText()
  const [changelogId, setChangelogId] = useState(
    changelogs.find((c) => c.id === initialId)?.id ?? changelogs[0]?.id ?? ""
  )
  const changelog = changelogs.find((c) => c.id === changelogId) ?? changelogs[0]
  const create = useCreateEntry(changelog?.id ?? "")
  const [title, setTitle] = useState("")
  const [locale, setLocale] = useState(changelog?.default_locale ?? "en")
  const [labels, setLabels] = useState<ChangelogLabel[]>(["new"])
  const ok = !!changelog && title.trim().length >= 3 && labels.length > 0
  const toggle = (l: ChangelogLabel) =>
    setLabels((cur) =>
      cur.includes(l) ? cur.filter((x) => x !== l) : LABELS.filter((x) => x === l || cur.includes(x))
    )
  const locales = changelog?.locales ?? []
  return (
    <FormPage
      inline
      title={<Trans>New post</Trans>}
      description={
        <Trans>Start with a title. You write the text next, and it stays a draft until it is published.</Trans>
      }
      submit={<Trans>Create entry</Trans>}
      ready={ok}
      busy={create.isPending}
      error={create.error}
      onCancel={onClose}
      onSubmit={() =>
        changelog &&
        create.mutate(
          { locale, title: title.trim(), labels },
          { onSuccess: (entry) => navigate(entryLink(changelog.id, entry.id, locale)) }
        )
      }
      testId="new-entry-form"
    >
      <Field label={<Trans>Title</Trans>} htmlFor="new-entry-title" hint={<Trans>At least 3 characters.</Trans>}>
        <Input
          id="new-entry-title"
          value={title}
          maxLength={200}
          autoFocus
          required
          onChange={(e) => setTitle(e.target.value)}
          data-testid="new-entry-title"
        />
      </Field>
      <Field label={<Trans>Labels</Trans>}>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t`Labels`}>
          {LABELS.map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={labels.includes(l)}
              onClick={() => toggle(l)}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-body font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                labels.includes(l) ? LABEL_TONES[l] : "border-border text-muted-foreground"
              )}
              data-testid={`new-entry-label-${l}`}
            >
              {labelText[l]}
            </button>
          ))}
        </div>
      </Field>
      <FormGrid>
        {changelogs.length > 1 && (
          <Field label={<Trans>Changelog</Trans>} htmlFor="new-entry-changelog">
            <ChoiceSelect
              id="new-entry-changelog"
              value={changelogId}
              onChange={(id) => {
                setChangelogId(id)
                const next = changelogs.find((c) => c.id === id)
                if (next && !next.locales.includes(locale)) setLocale(next.default_locale)
              }}
              options={changelogs.map((c) => [c.id, c.name] as const)}
              label={t`Changelog`}
            />
          </Field>
        )}
        {locales.length > 1 && (
          <Field label={<Trans>Language</Trans>} htmlFor="new-entry-locale">
            <ChoiceSelect
              id="new-entry-locale"
              value={locale}
              onChange={setLocale}
              options={locales.map((l) => [l, localeName(l)] as const)}
              label={t`Language`}
            />
          </Field>
        )}
      </FormGrid>
    </FormPage>
  )
}

function plain(md: string) {
  return md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function useEntryText(changelog: Changelog, entry: ChangelogEntrySummary) {
  const { i18n } = useLingui()
  const full = useEntry(changelog.id, entry.id).data
  const tr =
    full?.translations.find((x) => x.locale === i18n.locale) ??
    full?.translations.find((x) => x.locale === changelog.default_locale) ??
    full?.translations[0]
  const title =
    tr?.published?.title ?? tr?.title ?? entryTitle(entry.translations, i18n.locale, changelog.default_locale)
  const body = tr?.published?.excerpt || plain(tr?.body ?? "")
  return { title, body, loading: !full }
}

const toneOf = { published: "ok", scheduled: "brand", draft: "quiet" } as const

function EntryRow({
  e,
  changelog,
  inbox,
  cursor,
  checked,
  selecting,
  onToggle,
  onOpen,
}: {
  e: ChangelogEntrySummary
  changelog: Changelog
  inbox?: Inbox
  cursor: boolean
  checked: boolean
  selecting: boolean
  onToggle: (range: boolean) => void
  onOpen: () => void
}) {
  const { i18n } = useLingui()
  const stateText = useEntryStateText()
  const labelText = useLabelText()
  const failureText = useFailureText()
  const { title, body } = useEntryText(changelog, e)
  const when =
    e.state === "published" && e.published_at ? (
      formatShort(e.published_at, i18n.locale)
    ) : e.state === "scheduled" && e.publish_at ? (
      formatShort(e.publish_at, i18n.locale)
    ) : (
      <Trans>not published</Trans>
    )
  const failed = e.schedule_failed ? failureText[e.schedule_failed.reason] : undefined
  return (
    <ListRow
      rowId={e.id}
      cursor={cursor}
      onClick={onOpen}
      check={{ checked, selecting, name: title, onToggle }}
      testId="entry-row"
      icon={
        failed ? (
          <TriangleAlertIcon aria-hidden className="size-3.5 text-warn" />
        ) : (
          <span aria-hidden className={cn("size-2 rounded-full", STATE_DOT[e.state])} />
        )
      }
      title={title}
      secondary={body}
      labels={
        <>
          {failed && (
            <span className="text-caption text-warn" title={failed} data-testid="entry-schedule-failed">
              <Trans>Publishing on schedule failed.</Trans>
            </span>
          )}
          <ToneChip tone={toneOf[e.state]} testId="entry-state" state={e.state}>
            {stateText[e.state]}
          </ToneChip>
          {e.labels.map((l) => (
            <ToneChip key={l} tone="raise">
              {labelText[l]}
            </ToneChip>
          ))}
          {inbox && <ProductTag id={inbox.id} always />}
        </>
      }
      meta={changelog.locales.length > 1 && <LocaleChips e={e} changelog={changelog} />}
      date={when}
    />
  )
}

const STATE_DOT = { published: "bg-ok", scheduled: "bg-brand", draft: "border-thin border-muted-foreground" }

export function EntryPreview({ changelog, entry }: { changelog: Changelog; entry: ChangelogEntrySummary }) {
  const { t } = useLingui()
  const inbox = (useInboxes().data ?? []).find((i) => i.id === changelog.inbox_id)
  const labelText = useLabelText()
  const { title, body } = useEntryText(changelog, entry)
  const color = inbox?.branding.color ?? "var(--brand)"
  const host = changelog.url.replace(/^https?:\/\//, "").replace(/\/$/, "")
  const name = inbox?.name
  return (
    <PropertiesPanel label={t`Preview`} look="ruled" docked={false} className="max-panes:hidden">
      <PropertyGroup title={name ? t`How it looks in ${name}` : t`How it looks`} testId="entry-preview">
        <PropertyBody>
          <div className="overflow-hidden rounded-panel border border-hairline bg-surface">
            <div className="flex items-center gap-2 px-4 py-3">
              {inbox && <InboxMark name={inbox.name} color={inbox.branding.color} className="size-5.5 text-caption" />}
              <span className="flex-1 text-body font-semibold">
                <Trans>What’s new</Trans>
              </span>
            </div>
            <div className="relative h-21">
              {entry.image ? (
                <img src={entry.image.url} alt="" className="size-full object-cover" />
              ) : (
                <div
                  className="size-full"
                  style={{ background: `linear-gradient(135deg, ${color}, color-mix(in oklab, ${color} 45%, white))` }}
                />
              )}
              {entry.labels[0] && (
                <span className="absolute start-3.5 bottom-3.5 rounded-full bg-white px-2 py-0.5 text-caption font-semibold text-black">
                  {labelText[entry.labels[0]]}
                </span>
              )}
            </div>
            <div className="flex flex-col gap-1 p-3">
              <p className="text-body font-semibold break-words">{title}</p>
              {body ? (
                <p className="line-clamp-4 text-small break-words text-muted-foreground">{body}</p>
              ) : (
                <p className="text-small text-faint">
                  <Trans>No text yet.</Trans>
                </p>
              )}
            </div>
          </div>
        </PropertyBody>
        <PropertyNote>
          <Trans>Shown in the chat bubble, the apps and on {host}.</Trans>
        </PropertyNote>
      </PropertyGroup>
    </PropertiesPanel>
  )
}

export function EntryList({
  rows,
  changelogs,
  pending,
  error,
  onRetry,
  hasMore,
  loadingMore,
  onMore,
  empty,
  onClear,
  scope,
  active,
  onCursor,
}: {
  rows: ChangelogEntrySummary[]
  changelogs: Map<string, Changelog>
  pending: boolean
  error: unknown
  onRetry: () => void
  hasMore?: boolean
  loadingMore?: boolean
  onMore?: () => void
  empty: React.ReactNode
  onClear?: () => void
  scope: string
  active: boolean
  onCursor?: (e: ChangelogEntrySummary | undefined) => void
}) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const inboxes = new Map((useInboxes().data ?? []).map((i) => [i.id, i]))
  const selection = useSelection(
    rows.map((e) => e.id),
    scope
  )
  const listRef = useRef<HTMLDivElement>(null)
  const open = (id: string) => {
    const e = rows.find((x) => x.id === id)
    const c = e && changelogs.get(e.changelog_id)
    if (e && c) navigate(entryLink(c.id, e.id, c.default_locale))
  }
  const { cursorId, setCursorId } = useListCursor(rows, null, open, active, listRef, true, true)
  const [seen, setSeen] = useState(scope)
  if (seen !== scope) {
    setSeen(scope)
    setCursorId(null)
  }
  const shown = rows.find((e) => e.id === cursorId) ?? rows[0]
  useEffect(() => onCursor?.(shown), [shown, onCursor])
  useHotkeys(
    {
      [SHORTCUTS.select]: () => cursorId && selection.toggle(cursorId),
      ...(selection.selecting ? { Escape: selection.stop } : {}),
    },
    active
  )
  const many = changelogs.size > 1
  return (
    <div ref={listRef} className="flex min-w-0 flex-1 flex-col">
      {pending ? (
        <div aria-busy>
          <ListSkeleton />
        </div>
      ) : error && rows.length === 0 ? (
        <EmptyView
          title={<ErrorLine error={error} />}
          action={
            <Button variant="line" size="bar" onClick={onRetry}>
              <Trans>Try again</Trans>
            </Button>
          }
        />
      ) : rows.length === 0 ? (
        <EmptyView
          look="hero"
          icon={<MegaphoneIcon aria-hidden className="size-6.5 text-faint" />}
          testId="changelog-entries-empty"
          title={empty}
          action={
            onClear && (
              <Button variant="line" size="bar" onClick={onClear}>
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
            {rows.map((e) => {
              const c = changelogs.get(e.changelog_id)
              if (!c) return null
              return (
                <EntryRow
                  key={e.id}
                  e={e}
                  changelog={c}
                  inbox={many ? inboxes.get(c.inbox_id) : undefined}
                  cursor={e.id === cursorId}
                  checked={selection.has(e.id)}
                  selecting={selection.selecting || selection.count > 0}
                  onToggle={(range) => selection.toggle(e.id, range)}
                  onOpen={() => (selection.count > 0 ? selection.toggle(e.id) : open(e.id))}
                />
              )
            })}
          </ul>
        </>
      )}
      {hasMore && (
        <div className="px-4 py-3 phone:px-3">
          <Button variant="line" size="bar" disabled={loadingMore} onClick={onMore}>
            <Trans>Load more</Trans>
          </Button>
        </div>
      )}
      <EntryBulkBar changelogs={changelogs} items={rows} selection={selection} />
    </div>
  )
}

export type EntryState = NonNullable<ChangelogEntryFilters["state"]> | ""

export function EntriesTab({
  changelog,
  state,
  label,
  onClear,
  active,
  onCursor,
}: {
  changelog: Changelog
  state: EntryState
  label: ChangelogLabel | ""
  onClear: () => void
  active: boolean
  onCursor?: (e: ChangelogEntrySummary | undefined) => void
}) {
  const filters: ChangelogEntryFilters = {
    state: state || undefined,
    label: label || undefined,
  }
  const entries = useEntries(changelog.id, filters)
  const items = entries.data?.pages.flatMap((p) => p.items) ?? []
  const filtering = !!(state || label)
  return (
    <div className="flex min-w-0 flex-1 flex-col" data-testid="changelog-entries">
      <EntryList
        rows={items}
        changelogs={new Map([[changelog.id, changelog]])}
        pending={entries.isPending}
        error={entries.error}
        onRetry={() => void entries.refetch()}
        hasMore={entries.hasNextPage}
        loadingMore={entries.isFetchingNextPage}
        onMore={() => void entries.fetchNextPage()}
        empty={
          filtering ? (
            <Trans>No entry matches.</Trans>
          ) : (
            <Trans>No entries yet. Tell your customers what changed in your latest release.</Trans>
          )
        }
        onClear={filtering ? onClear : undefined}
        scope={`${state}|${label}`}
        active={active}
        onCursor={onCursor}
      />
    </div>
  )
}
