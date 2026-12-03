import "@/features/changelog/i18n"
import { Trans, useLingui } from "@lingui/react/macro"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowUpRightIcon, EyeIcon, GlobeIcon, ListIcon, PlusIcon, SettingsIcon, TriangleAlertIcon } from "lucide-react"
import { useRef, useState } from "react"
import { useNavigate, useParams, useSearchParams } from "react-router"

import { InboxMark } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { MoreMenu } from "@/components/common/MoreMenu"
import { PublishedChip } from "@/components/common/PublishedChip"
import { CHANGELOG_KEYS, keyLabel } from "@/components/common/ShortcutSheet"
import { FilterButton, FilterField, type ActiveFilter } from "@/components/shell/FilterChips"
import { InlineSearch } from "@/components/shell/InlineSearch"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { CreateChangelogDialog } from "@/features/changelog/CreateChangelogDialog"
import { EntriesTab, EntryList, EntryPreview, NewEntryForm, type EntryState } from "@/features/changelog/EntriesTab"
import {
  changelogLink,
  changelogOfInbox,
  entryLink,
  useAllEntries,
  useChangelog,
  useChangelogs,
  useUpdateChangelog,
} from "@/features/changelog/queries"
import { PreviewDialog } from "@/features/changelog/PreviewDialog"
import { SettingsTab } from "@/features/changelog/SettingsTab"
import {
  entryTitle,
  ErrorLine,
  LABELS,
  useEntryStateText,
  useFailureText,
  useLabelText,
  useTranslationStateText,
} from "@/features/changelog/text"
import { HelpBody, HelpShell } from "@/app/HelpShell"
import { useLocaleName } from "@/features/help/text"
import { useInboxFilter } from "@/features/inbox/inboxFilter"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { keys } from "@/lib/keys"
import type { ChangelogEntrySummary, ChangelogLabel, Inbox } from "@/lib/api"
import { useSession } from "@/lib/session"
import { isSupport, useInboxes } from "@/lib/workspace"

export { EntryEditorPage } from "@/features/changelog/EntryEditor"

const TABS = ["entries", "settings"] as const
type Tab = (typeof TABS)[number]

const VIEWS = ["published", "scheduled", "draft"] as const
const ENTRY_STATES: Exclude<EntryState, "">[] = ["draft", "scheduled", "published", "changed"]
type View = (typeof VIEWS)[number]

export function ChangelogHome() {
  const { t, i18n } = useLingui()
  const queryClient = useQueryClient()
  const [inboxId] = useInboxFilter()
  const [params, setParams] = useSearchParams()
  const changelogs = useChangelogs()
  const items = (changelogs.data ?? []).filter((c) => !inboxId || c.inbox_id === inboxId)
  const byId = new Map(items.map((c) => [c.id, c]))
  const inboxes = useInboxes().data ?? []
  const navigate = useNavigate()
  const localeName = useLocaleName()
  const labelText = useLabelText()
  const failureText = useFailureText()
  const { canManage, workspaceId } = useSession()
  const [creating, setCreating] = useState<Inbox | null>(null)
  const [writing, setWriting] = useState(false)
  const [shown, setShown] = useState<ChangelogEntrySummary | undefined>()
  const search = useRef<HTMLInputElement>(null)
  const [filterOpen, setFilterOpen] = useState(false)
  const raw = params.get("state") as View | null
  const view: View | "" = raw && VIEWS.includes(raw) ? raw : ""
  const query = params.get("q") ?? ""
  const label = (params.get("label") ?? "") as ChangelogLabel | ""
  const locale = params.get("locale") ?? ""
  const set = (key: string, value: string) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true }
    )
  const entries = useAllEntries(
    items.map((c) => c.id),
    { ...(view ? { state: view } : {}), ...(label ? { label } : {}) }
  )
  const when = (e: ChangelogEntrySummary) => e.published_at ?? e.publish_at ?? e.created_at
  const needle = query.trim().toLowerCase()
  const rows = entries.data
    .filter((e) => byId.has(e.changelog_id))
    .filter((e) => !locale || e.translations.some((x) => x.locale === locale))
    .filter((e) => !needle || e.translations.some((x) => x.title.toLowerCase().includes(needle)))
    .sort((a, b) => when(b).localeCompare(when(a)))
  const filtering = !!(needle || label || locale || view)
  const failed = rows.filter((e) => e.schedule_failed)
  const shownLog = shown && byId.get(shown.changelog_id)
  const shownInboxes = (inboxId ? inboxes.filter((i) => i.id === inboxId) : inboxes).filter(isSupport)
  const missing =
    canManage && changelogs.data ? shownInboxes.find((i) => !changelogOfInbox(changelogs.data, i.id)) : undefined
  const newKey = keyLabel(CHANGELOG_KEYS.newEntry).join("")
  const open = !creating && !writing
  const counts = items.reduce(
    (n, c) => ({
      published: n.published + c.counts.published,
      scheduled: n.scheduled + c.counts.scheduled,
      all: n.all + c.counts.entries,
    }),
    { all: 0, published: 0, scheduled: 0 }
  )
  const viewCounts: Record<View, number> = {
    published: counts.published,
    scheduled: counts.scheduled,
    draft: counts.all - counts.published - counts.scheduled,
  }
  const viewNames: Record<View, string> = { published: t`Published`, scheduled: t`Scheduled`, draft: t`Drafts` }
  const locales = [...new Set(items.flatMap((c) => c.locales))]
  const fmt = new Intl.NumberFormat(i18n.locale)
  const reset = () => setParams(new URLSearchParams(), { replace: true })
  useHotkeys(
    {
      ...(missing ? { [CHANGELOG_KEYS.create]: () => setCreating(missing) } : {}),
      ...(items.length > 0 ? { [CHANGELOG_KEYS.newEntry]: () => setWriting(true) } : {}),
      ...(items.length > 0 || missing ? { [CHANGELOG_KEYS.manage]: () => navigate("/updates/changelogs") } : {}),
      "/": () => search.current?.focus(),
    },
    open
  )
  const emptyText = filtering ? <Trans>No entry matches.</Trans> : <Trans>Write the first entry with New post.</Trans>
  const firstFailed = failed[0]
  const firstFailedLog = firstFailed && byId.get(firstFailed.changelog_id)
  const chips: ActiveFilter[] = [
    ...(view ? [{ key: "state", label: t`State`, value: viewNames[view], onRemove: () => set("state", "") }] : []),
    ...(label ? [{ key: "label", label: t`Label`, value: labelText[label], onRemove: () => set("label", "") }] : []),
    ...(locale
      ? [{ key: "locale", label: t`Language`, value: localeName(locale), onRemove: () => set("locale", "") }]
      : []),
  ]
  return (
    <HelpShell
      view="updates"
      testId="changelog-home"
      headTestId="changelog-head"
      crumbs={[{ label: t`Updates` }]}
      chips={chips}
      onClearChips={reset}
      filter={
        items.length > 0 && (
          <FilterButton
            look="icon"
            panel="form"
            open={filterOpen}
            onOpenChange={setFilterOpen}
            active={chips.length}
            shortcut="F"
          >
            <div className="flex flex-col gap-2.5" data-testid="changelog-filters">
              <FilterField label={<Trans>State</Trans>}>
                {(id) => (
                  <NativeSelect
                    id={id}
                    size="sm"
                    value={view}
                    onChange={(e) => set("state", e.target.value)}
                    className="w-40"
                    data-testid="changelog-state"
                  >
                    <NativeSelectOption value="">{t`Every state`}</NativeSelectOption>
                    {VIEWS.map((v) => (
                      <NativeSelectOption key={v} value={v}>
                        {`${viewNames[v]} · ${fmt.format(viewCounts[v])}`}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                )}
              </FilterField>
              <FilterField label={<Trans>Label</Trans>}>
                {(id) => (
                  <NativeSelect
                    id={id}
                    size="sm"
                    value={label}
                    onChange={(e) => set("label", e.target.value)}
                    className="w-40"
                    data-testid="changelog-label"
                  >
                    <NativeSelectOption value="">{t`All labels`}</NativeSelectOption>
                    {LABELS.map((l) => (
                      <NativeSelectOption key={l} value={l}>
                        {labelText[l]}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                )}
              </FilterField>
              {locales.length > 1 && (
                <FilterField label={<Trans>Language</Trans>}>
                  {(id) => (
                    <NativeSelect
                      id={id}
                      size="sm"
                      value={locale}
                      onChange={(e) => set("locale", e.target.value)}
                      className="w-40"
                      data-testid="changelog-locale"
                    >
                      <NativeSelectOption value="">{t`All languages`}</NativeSelectOption>
                      {locales.map((l) => (
                        <NativeSelectOption key={l} value={l}>
                          {localeName(l)}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  )}
                </FilterField>
              )}
            </div>
          </FilterButton>
        )
      }
      actions={
        <MoreMenu
          actions={[
            (items.length > 0 || missing) && {
              key: "changelogs",
              label: <Trans>Changelogs</Trans>,
              icon: <ListIcon aria-hidden />,
              shortcut: CHANGELOG_KEYS.manage,
              onClick: () => navigate("/updates/changelogs"),
              testId: "changelog-home-menu",
            },
            items.length > 0 &&
              missing && {
                key: "create",
                label: <Trans>Create changelog</Trans>,
                icon: <PlusIcon aria-hidden />,
                shortcut: CHANGELOG_KEYS.create,
                onClick: () => setCreating(missing),
                testId: "changelog-create",
              },
          ]}
        />
      }
      primary={
        items.length > 0 && !writing
          ? { label: t`New post`, onClick: () => setWriting(true), shortcut: newKey, testId: "new-entry" }
          : items.length === 0 && missing
            ? { label: t`Create changelog`, onClick: () => setCreating(missing), testId: "changelog-create" }
            : undefined
      }
      tools={
        items.length > 0 && (
          <InlineSearch
            value={query}
            onChange={(v) => set("q", v)}
            inputRef={search}
            placeholder={t`Search entries…`}
            label={t`Search entries`}
            testId="changelog-search"
          />
        )
      }
    >
      <div className="flex min-h-full min-w-0 flex-1">
        <section className="flex min-w-0 flex-1 flex-col">
          {writing && (
            <div className="px-4 pt-3 phone:px-3">
              <NewEntryForm changelogs={items} initialId={shownLog?.id} onClose={() => setWriting(false)} />
            </div>
          )}
          {failed.length > 0 && firstFailed && firstFailedLog && (
            <div
              role="alert"
              className="mx-4 mt-3 flex flex-wrap items-center gap-3 rounded-panel bg-warn-wash px-3 py-2.5 phone:mx-3"
              data-testid="changelog-failed-banner"
            >
              <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-warn" />
              <p className="m-0 min-w-0 flex-1 text-small">
                <span className="font-semibold text-foreground">
                  <Trans>Publishing on schedule failed.</Trans>
                </span>{" "}
                <span className="text-muted-foreground">
                  {entryTitle(firstFailed.translations, firstFailedLog.default_locale)}
                  {": "}
                  {firstFailed.schedule_failed && failureText[firstFailed.schedule_failed.reason]}{" "}
                  <Trans>Publish it now or schedule it again.</Trans>
                </span>
              </p>
              <Button
                variant="line"
                size="bar"
                onClick={() =>
                  navigate(entryLink(firstFailed.changelog_id, firstFailed.id, firstFailedLog.default_locale))
                }
              >
                <Trans>Review</Trans>
              </Button>
            </div>
          )}
          {!changelogs.isPending && items.length === 0 ? (
            <EmptyView
              title={changelogs.error ? <ErrorLine error={changelogs.error} /> : <Trans>No changelog yet</Trans>}
              text={
                <Trans>
                  Tell your customers what is new, improved and fixed, on a public page, in the chat widget and by mail.
                </Trans>
              }
            />
          ) : (
            <EntryList
              rows={rows}
              changelogs={byId}
              pending={changelogs.isPending || entries.isPending}
              error={changelogs.error ?? entries.error}
              onRetry={() => void queryClient.invalidateQueries({ queryKey: keys.changelog(workspaceId) })}
              empty={emptyText}
              onClear={filtering ? reset : undefined}
              scope={`${view}|${label}|${locale}|${needle}|${inboxId}`}
              active={open}
              onCursor={setShown}
            />
          )}
        </section>
        {shown && shownLog && <EntryPreview changelog={shownLog} entry={shown} />}
      </div>
      {creating && (
        <CreateChangelogDialog
          inboxId={creating.id}
          inboxName={creating.name}
          onClose={() => setCreating(null)}
          onCreated={(c) => {
            setCreating(null)
            navigate(changelogLink(c.id, "settings"))
          }}
        />
      )}
    </HelpShell>
  )
}

export function ChangelogPane() {
  const { t } = useLingui()
  const { changelogId = "" } = useParams()
  const [params, setParams] = useSearchParams()
  const labelText = useLabelText()
  const entryStateText = useEntryStateText()
  const translationText = useTranslationStateText()
  const [filterOpen, setFilterOpen] = useState(false)
  const rawState = params.get("state") as EntryState | null
  const state: EntryState = rawState && ENTRY_STATES.includes(rawState) ? rawState : ""
  const rawLabel = params.get("label") as ChangelogLabel | null
  const label: ChangelogLabel | "" = rawLabel && LABELS.includes(rawLabel) ? rawLabel : ""
  const stateNames: Record<Exclude<EntryState, "">, string> = {
    draft: entryStateText.draft,
    scheduled: entryStateText.scheduled,
    published: entryStateText.published,
    changed: translationText.changed,
  }
  const set = (key: string, value: string) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true }
    )
  const clear = () =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p)
        next.delete("state")
        next.delete("label")
        return next
      },
      { replace: true }
    )
  const navigate = useNavigate()
  const changelog = useChangelog(changelogId)
  const patch = useUpdateChangelog(changelogId)
  const { canManage } = useSession()
  const inbox = (useInboxes().data ?? []).find((i) => i.id === changelog.data?.inbox_id)
  const [preview, setPreview] = useState(false)
  const [writing, setWriting] = useState(false)
  const [shown, setShown] = useState<ChangelogEntrySummary | undefined>()
  const raw = params.get("tab")
  const tab: Tab = raw === "settings" && canManage ? "settings" : "entries"
  const setTab = (v: Tab) => navigate(changelogLink(changelogId, v === "entries" ? undefined : v), { replace: true })
  const c = changelog.data
  const busy = preview || writing

  useHotkeys(
    {
      [CHANGELOG_KEYS.entries]: () => setTab("entries"),
      [CHANGELOG_KEYS.preview]: () => setPreview(true),
      ...(tab === "entries" ? { [CHANGELOG_KEYS.newEntry]: () => setWriting(true) } : {}),
      ...(canManage ? { [CHANGELOG_KEYS.settings]: () => setTab("settings") } : {}),
      ...(c?.published ? { [CHANGELOG_KEYS.openPage]: () => window.open(c.url, "_blank", "noopener,noreferrer") } : {}),
      ...(canManage && c ? { [CHANGELOG_KEYS.publish]: () => patch.mutate({ published: !c.published }) } : {}),
    },
    !!c && !busy
  )

  const back = { label: t`Updates`, to: "/updates", testId: "top-back" }
  if (!c)
    return (
      <HelpShell view="updates" testId="changelog" crumbs={[back]}>
        {changelog.isPending ? (
          <div aria-busy="true">
            <ListSkeleton rows={3} />
          </div>
        ) : (
          <EmptyView title={<ErrorLine error={changelog.error} />} />
        )}
      </HelpShell>
    )
  const newKey = keyLabel(CHANGELOG_KEYS.newEntry).join("")
  const chips: ActiveFilter[] =
    tab === "entries"
      ? [
          ...(state
            ? [{ key: "state", label: t`State`, value: stateNames[state], onRemove: () => set("state", "") }]
            : []),
          ...(label
            ? [{ key: "label", label: t`Label`, value: labelText[label], onRemove: () => set("label", "") }]
            : []),
        ]
      : []
  return (
    <HelpShell
      view="updates"
      testId="changelog"
      headTestId="changelog-head"
      crumbs={[back, { label: c.name, testId: "changelog-name" }]}
      product={inbox && <InboxMark name={inbox.name} color={inbox.branding.color} className="size-5 text-caption" />}
      chips={chips}
      onClearChips={clear}
      filter={
        tab === "entries" && (
          <FilterButton
            look="icon"
            panel="form"
            open={filterOpen}
            onOpenChange={setFilterOpen}
            active={chips.length}
            shortcut="F"
          >
            <div className="flex flex-col gap-2.5" data-testid="changelog-filters">
              <FilterField label={<Trans>State</Trans>}>
                {(id) => (
                  <NativeSelect
                    id={id}
                    size="sm"
                    value={state}
                    onChange={(e) => set("state", e.target.value)}
                    className="w-40"
                    data-testid="changelog-state"
                  >
                    <NativeSelectOption value="">{t`Any state`}</NativeSelectOption>
                    {ENTRY_STATES.map((v) => (
                      <NativeSelectOption key={v} value={v}>
                        {stateNames[v]}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                )}
              </FilterField>
              <FilterField label={<Trans>Label</Trans>}>
                {(id) => (
                  <NativeSelect
                    id={id}
                    size="sm"
                    value={label}
                    onChange={(e) => set("label", e.target.value)}
                    className="w-40"
                    data-testid="changelog-label"
                  >
                    <NativeSelectOption value="">{t`All labels`}</NativeSelectOption>
                    {LABELS.map((l) => (
                      <NativeSelectOption key={l} value={l}>
                        {labelText[l]}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                )}
              </FilterField>
            </div>
          </FilterButton>
        )
      }
      scope={
        <PublishedChip
          published={c.published}
          title={c.published ? c.url : t`Unpublished, only your team can see it`}
          testId="changelog-published"
        />
      }
      actions={
        <MoreMenu
          actions={[
            {
              key: "preview",
              label: <Trans>Preview</Trans>,
              icon: <EyeIcon aria-hidden />,
              shortcut: CHANGELOG_KEYS.preview,
              onClick: () => setPreview(true),
              testId: "changelog-preview",
            },
            c.published && {
              key: "open",
              label: <Trans>View changelog</Trans>,
              icon: <ArrowUpRightIcon aria-hidden className="rtl:-scale-x-100" />,
              shortcut: CHANGELOG_KEYS.openPage,
              href: c.url,
              testId: "changelog-open-public",
            },
            canManage && {
              key: "publish",
              label: c.published ? <Trans>Unpublish</Trans> : <Trans>Publish</Trans>,
              icon: <GlobeIcon aria-hidden />,
              shortcut: CHANGELOG_KEYS.publish,
              disabled: patch.isPending,
              onClick: () => patch.mutate({ published: !c.published }),
              separated: true,
              testId: "changelog-publish",
            },
            canManage &&
              (tab === "settings"
                ? {
                    key: "entries",
                    label: <Trans>Entries</Trans>,
                    icon: <ListIcon aria-hidden />,
                    shortcut: CHANGELOG_KEYS.entries,
                    onClick: () => setTab("entries"),
                    testId: "changelog-tab-entries",
                  }
                : {
                    key: "settings",
                    label: <Trans>Settings</Trans>,
                    icon: <SettingsIcon aria-hidden />,
                    shortcut: CHANGELOG_KEYS.settings,
                    onClick: () => setTab("settings"),
                    testId: "changelog-tab-settings",
                  }),
          ]}
        />
      }
      primary={
        tab === "entries" && !writing
          ? { label: t`New post`, onClick: () => setWriting(true), shortcut: newKey, testId: "new-entry" }
          : undefined
      }
    >
      <ErrorLine error={patch.error} className="px-4 pt-3 phone:px-3" />
      {tab === "entries" && (
        <div key={c.id} className="flex min-h-full min-w-0 flex-1">
          <section className="flex min-w-0 flex-1 flex-col">
            {writing && (
              <div className="px-4 pt-3 phone:px-3">
                <NewEntryForm changelogs={[c]} onClose={() => setWriting(false)} />
              </div>
            )}
            <EntriesTab changelog={c} state={state} label={label} onClear={clear} active={!busy} onCursor={setShown} />
          </section>
          {shown && <EntryPreview changelog={c} entry={shown} />}
        </div>
      )}
      {tab === "settings" && canManage && (
        <HelpBody wide>
          <SettingsTab changelog={c} />
        </HelpBody>
      )}
      {preview && <PreviewDialog changelog={c} onClose={() => setPreview(false)} />}
    </HelpShell>
  )
}
