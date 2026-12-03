import "@/features/designs/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { ArchiveIcon, LanguagesIcon, LayoutTemplateIcon, PaletteIcon, TriangleAlertIcon } from "lucide-react"
import { useRef, useState } from "react"
import { useLocation, useNavigate, useSearchParams } from "react-router"

import { ErrorLine, Notice, toast } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { GroupHeader } from "@/components/common/GroupHeader"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { ListRow } from "@/components/common/ListRow"
import { ProductScopeCrumb, useProductScope } from "@/components/common/ProductFilter"
import { DESIGN_KEYS, SHORTCUTS } from "@/components/common/ShortcutSheet"
import { formatDateTime, formatShort } from "@/components/common/text"
import { FilterButton, FilterChips, FilterField, type ActiveFilter } from "@/components/shell/FilterChips"
import { InlineSearch } from "@/components/shell/InlineSearch"
import { PageHeader } from "@/components/shell/PageHeader"
import { ViewTabs } from "@/components/shell/ViewTabs"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { useClosedGroups } from "@/features/broadcasts/BroadcastsFrame"
import { DesignBulkBar } from "@/features/designs/Bulk"
import { NewDesignDialog, type NewDesign } from "@/features/designs/NewDesignDialog"
import {
  designLink,
  useDesigns,
  useRestoreDesign,
  useShowArchivedDesigns,
  useTemplates,
} from "@/features/designs/queries"
import { useCategory, useTemplateLocales } from "@/features/designs/text"
import { useListCursor } from "@/features/inbox/listCursor"
import { useDebounced } from "@/hooks/use-debounced"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useSelection } from "@/hooks/use-selection"
import type { EmailDesignSummary, EmailTemplate, EmailTemplateLocale } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

const LOCALES: EmailTemplateLocale[] = ["en", "tr", "de"]
const KINDS = ["newsletter", "product", "announcement", "onboarding", "event", "digest"]

const sheet = "relative h-65 w-46 overflow-hidden rounded-t-md bg-white shadow-md"
const box =
  "relative flex h-74.25 justify-center overflow-hidden rounded-xl border bg-surface pt-4.5 transition-colors group-hover:border-faint"
const grid = "grid grid-cols-gallery gap-x-4 gap-y-5"

function TemplateCard({ tpl, locale, onUse }: { tpl: EmailTemplate; locale: EmailTemplateLocale; onUse: () => void }) {
  const { t } = useLingui()
  const category = useCategory()
  const own = tpl.locales.includes(locale)
  const title = tpl.name
  const kind = category(tpl.category)
  return (
    <li>
      <button
        type="button"
        onClick={onUse}
        title={tpl.description}
        className="group flex w-full flex-col gap-2.5 rounded-xl text-start outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid="template-card"
        data-slug={tpl.slug}
      >
        <span className={box}>
          <span className={sheet}>
            <img
              src={tpl.preview_url}
              alt={t`Preview of ${title}`}
              loading="lazy"
              className="absolute inset-x-0 top-0 w-full transition-transform duration-500 group-hover:-translate-y-3/50"
            />
          </span>
        </span>
        <span className="flex min-w-0 flex-col leading-snug">
          <span className="truncate text-body font-semibold">{tpl.name}</span>
          <span className="flex min-w-0 items-center gap-1.5 text-caption text-faint">
            <span className="truncate">
              <Trans>Gallery · {kind}</Trans>
            </span>
            {!own && (
              <span className="inline-flex shrink-0 items-center gap-1">
                <LanguagesIcon className="size-3" />
                <Trans>Text in English</Trans>
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  )
}

function DesignRow({
  d,
  cursor,
  checked,
  selecting,
  onToggle,
  product,
}: {
  d: EmailDesignSummary
  cursor: boolean
  checked: boolean
  selecting: boolean
  onToggle?: (range: boolean) => void
  product?: string
}) {
  const { t, i18n } = useLingui()
  const restore = useRestoreDesign()
  const archived = !!d.archived_at
  return (
    <ListRow
      to={designLink(d.id)}
      rowId={d.id}
      cursor={cursor}
      check={{ checked, selecting, name: d.name, hidden: !onToggle, onToggle: (range) => onToggle?.(range) }}
      unread={archived ? false : undefined}
      testId="design-card"
      icon={<LayoutTemplateIcon aria-hidden className="size-4 text-muted-foreground" />}
      title={d.name}
      secondary={product}
      labels={
        restore.error ? (
          <ErrorLine error={restore.error} />
        ) : (
          archived && (
            <span className="inline-flex items-center gap-1 text-caption text-muted-foreground">
              <ArchiveIcon aria-hidden className="size-3" />
              <Trans>Archived</Trans>
            </span>
          )
        )
      }
      date={
        <time dateTime={d.updated_at} title={formatDateTime(d.updated_at, i18n.locale)}>
          {formatShort(d.updated_at, i18n.locale)}
        </time>
      }
      action={
        archived && (
          <Button
            variant="line"
            size="bar"
            disabled={restore.isPending}
            onClick={() => restore.mutate(d.id, { onSuccess: () => toast(t`Design restored`) })}
            data-testid="design-restore"
          >
            <Trans>Restore</Trans>
          </Button>
        )
      }
    />
  )
}

function DesignsHead({
  gallery,
  product,
  filter,
  onNew,
  children,
}: {
  gallery: boolean
  product?: React.ReactNode
  filter?: React.ReactNode
  onNew: () => void
  children?: React.ReactNode
}) {
  const { t } = useLingui()
  const tabs = [
    { key: "mine", label: t`Mine`, to: "/broadcasts/designs", testId: "designs-tab-mine" },
    { key: "gallery", label: t`Gallery`, to: "/broadcasts/designs/new", testId: "designs-tab-gallery" },
  ]
  return (
    <>
      <PageHeader
        title={t`Designs`}
        filter={filter}
        primary={{ label: t`New design`, onClick: onNew, testId: "designs-home-new" }}
        testId="designs-head"
      />
      <ViewTabs tabs={tabs} current={gallery ? "gallery" : "mine"} label={t`Designs`}>
        {product}
        {children}
      </ViewTabs>
    </>
  )
}

function Mine({ onNew, active }: { onNew: () => void; active: boolean }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const inboxes = useInboxes().data ?? []
  const { chosen, inboxId, set } = useProductScope()
  const [archived, setArchived] = useShowArchivedDesigns()
  const [filterOpen, setFilterOpen] = useState(false)
  const [q, setQ] = useState("")
  const query = useDebounced(q.trim(), 250)
  const live = useDesigns(inboxId, query, false)
  const gone = useDesigns(inboxId, query, true, archived)
  const sources = archived ? [live, gone] : [live]
  const all = sources
    .flatMap((l) => l.data?.pages.flatMap((p) => p.items) ?? [])
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  const [closed, toggleGroup] = useClosedGroups()
  const byProduct = !inboxId && inboxes.length > 1
  const groups = byProduct
    ? [
        ...inboxes.map((i) => ({
          key: i.id,
          name: i.name,
          color: i.branding.color ?? "",
          rows: all.filter((d) => d.inbox_id === i.id),
        })),
        {
          key: "none",
          name: t`Every product`,
          color: "",
          rows: all.filter((d) => !inboxes.some((i) => i.id === d.inbox_id)),
        },
      ].filter((g) => g.rows.length > 0)
    : [{ key: "all", name: "", color: "", rows: all }]
  const grouped = groups.length > 1
  const items = groups.flatMap((g) => (grouped && closed.has(g.key) ? [] : g.rows))
  const selection = useSelection(
    items.filter((d) => !d.archived_at).map((d) => d.id),
    `${inboxId}|${query}|${archived}`
  )
  const selecting = selection.selecting || selection.count > 0
  const listRef = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const { cursorId, setCursorId, moveCursor, openCursor } = useListCursor(
    items,
    null,
    (id) => navigate(designLink(id)),
    active,
    listRef,
    true,
    true
  )
  const [scope, setScope] = useState(`${inboxId}|${query}|${archived}`)
  if (scope !== `${inboxId}|${query}|${archived}`) {
    setScope(`${inboxId}|${query}|${archived}`)
    setCursorId(null)
  }
  useHotkeys(
    {
      [DESIGN_KEYS.search]: () => search.current?.focus(),
      [DESIGN_KEYS.archived]: () => setArchived(!archived),
      [SHORTCUTS.select]: () => {
        const d = items.find((x) => x.id === cursorId)
        if (d && !d.archived_at) selection.toggle(d.id)
      },
    },
    active
  )
  const pending = sources.some((l) => l.isPending)
  const error = sources.find((l) => l.error)?.error
  const more = sources.filter((l) => l.hasNextPage)
  const filters: ActiveFilter[] = archived
    ? [{ key: "archived", label: t`Show`, value: t`Archived`, onRemove: () => setArchived(false) }]
    : []
  return (
    <>
      <DesignsHead
        gallery={false}
        product={<ProductScopeCrumb value={chosen} onChange={(id) => set("inbox", id)} look="chip" />}
        onNew={onNew}
        filter={
          <FilterButton
            look="icon"
            panel="form"
            open={filterOpen}
            onOpenChange={setFilterOpen}
            active={filters.length}
            shortcut="F"
          >
            <div className="flex flex-col gap-2.5" data-testid="designs-filters">
              <FilterField label={<Trans>Show archived</Trans>}>
                {(id) => (
                  <Switch id={id} checked={archived} onCheckedChange={setArchived} data-testid="designs-archived" />
                )}
              </FilterField>
            </div>
          </FilterButton>
        }
      >
        <InlineSearch
          value={q}
          onChange={setQ}
          inputRef={search}
          placeholder={t`Search designs`}
          label={t`Search designs`}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault()
              moveCursor(e.key === "ArrowDown" ? 1 : -1)
            } else if (e.key === "Enter") {
              e.preventDefault()
              openCursor()
            }
          }}
          testId="designs-search"
        />
      </DesignsHead>
      <FilterChips filters={filters} />
      <div ref={listRef} className="pb-page flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid="list">
        <ErrorLine error={error} className="px-4 py-2" />
        {!pending && all.length > 0 && (
          <SelectAllRow selection={selection} total={items.filter((d) => !d.archived_at).length} label={t`Select all`}>
            <Trans>Select all</Trans>
          </SelectAllRow>
        )}
        <ul
          className="m-0 flex list-none flex-col p-0"
          aria-label={t`Designs`}
          aria-busy={pending}
          data-testid="design-grid"
        >
          {pending ? (
            <ListSkeleton />
          ) : (
            groups.map((g) => (
              <li key={g.key} className="flex flex-col" data-testid="list-group">
                {grouped && (
                  <GroupHeader
                    name={g.name}
                    count={g.rows.length}
                    color={g.color}
                    open={!closed.has(g.key)}
                    onToggle={() => toggleGroup(g.key)}
                    testId={`group-${g.key}`}
                  />
                )}
                {!(grouped && closed.has(g.key)) && (
                  <ul className="m-0 flex list-none flex-col p-0">
                    {g.rows.map((d) => (
                      <DesignRow
                        key={d.id}
                        d={d}
                        cursor={d.id === cursorId}
                        checked={selection.has(d.id)}
                        selecting={selecting}
                        onToggle={d.archived_at ? undefined : (range) => selection.toggle(d.id, range)}
                        product={byProduct ? undefined : inboxes.find((i) => i.id === d.inbox_id)?.name}
                      />
                    ))}
                  </ul>
                )}
              </li>
            ))
          )}
        </ul>
        {!pending && all.length === 0 && (
          <EmptyView
            look="hero"
            icon={<PaletteIcon aria-hidden className="size-6.5 text-faint" />}
            testId="designs-home-empty"
            title={query ? <Trans>No designs match.</Trans> : <Trans>No designs yet</Trans>}
            text={query && <Trans>Try another word, or show archived designs.</Trans>}
            action={
              !query && (
                <Button variant="line" size="bar" onClick={() => navigate("/broadcasts/designs/new")}>
                  <Trans>Browse the gallery</Trans>
                </Button>
              )
            }
          />
        )}
        {more.length > 0 && (
          <div className="px-4 py-3">
            <Button
              variant="line"
              size="bar"
              onClick={() => more.forEach((l) => void l.fetchNextPage())}
              disabled={more.some((l) => l.isFetchingNextPage)}
            >
              <Trans>Load more</Trans>
            </Button>
          </div>
        )}
      </div>
      <DesignBulkBar items={items} selection={selection} />
    </>
  )
}

function Gallery({
  locale,
  onLocale,
  onUse,
  onNew,
}: {
  locale: EmailTemplateLocale
  onLocale: (l: EmailTemplateLocale) => void
  onUse: (tpl: EmailTemplate) => void
  onNew: () => void
}) {
  const { t } = useLingui()
  const category = useCategory()
  const localeNames = useTemplateLocales()
  const templates = useTemplates(locale)
  const [kind, setKind] = useState("all")
  const [filterOpen, setFilterOpen] = useState(false)
  const all = templates.data ?? []
  const kinds = [
    ...KINDS.filter((k) => all.some((x) => x.category === k)),
    ...new Set(all.map((x) => x.category).filter((c) => !KINDS.includes(c))),
  ]
  const shown = kind === "all" ? all : all.filter((x) => x.category === kind)
  const english = shown.some((x) => !x.locales.includes(locale))
  const language = localeNames.find((l) => l.value === locale)?.label ?? locale
  const filters: ActiveFilter[] = [
    { key: "locale", label: t`Template language`, value: language, onRemove: () => onLocale("en") },
    ...(kind !== "all" ? [{ key: "kind", label: t`Kind`, value: category(kind), onRemove: () => setKind("all") }] : []),
  ].filter((f) => f.key !== "locale" || locale !== "en")
  return (
    <>
      <DesignsHead
        gallery
        onNew={onNew}
        filter={
          <FilterButton
            look="icon"
            panel="form"
            open={filterOpen}
            onOpenChange={setFilterOpen}
            active={filters.length}
            shortcut="F"
          >
            <div className="flex flex-col gap-2.5" data-testid="templates-filters">
              <FilterField label={<Trans>Template language</Trans>}>
                {(id) => (
                  <NativeSelect
                    id={id}
                    size="sm"
                    value={locale}
                    onChange={(e) => onLocale(e.target.value as EmailTemplateLocale)}
                    className="w-36"
                    data-testid="template-locale"
                  >
                    {localeNames.map((l) => (
                      <NativeSelectOption key={l.value} value={l.value}>
                        {l.label}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                )}
              </FilterField>
              {kinds.length > 1 && (
                <FilterField label={<Trans>Kind</Trans>}>
                  {(id) => (
                    <NativeSelect
                      id={id}
                      size="sm"
                      value={kind === "all" ? "" : kind}
                      onChange={(e) => setKind(e.target.value || "all")}
                      className="w-36"
                      data-testid="template-kind"
                    >
                      <NativeSelectOption value="">{t`Every kind`}</NativeSelectOption>
                      {kinds.map((k) => (
                        <NativeSelectOption key={k} value={k}>
                          {category(k)}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  )}
                </FilterField>
              )}
            </div>
          </FilterButton>
        }
      />
      <FilterChips filters={filters} />
      <div
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pt-4 pb-page phone:px-3"
        data-testid="list"
      >
        {english && (
          <p className="m-0 inline-flex items-center gap-1.5 text-small text-muted-foreground">
            <LanguagesIcon aria-hidden className="size-3.5" />
            <Trans>Text in English</Trans>
          </p>
        )}
        <ErrorLine error={templates.error} />
        {!templates.isPending && shown.length === 0 && !templates.error ? (
          <EmptyView
            testId="templates-empty"
            title={<Trans>No templates of this kind</Trans>}
            text={<Trans>Try another kind.</Trans>}
          />
        ) : (
          <ul className={grid} data-testid="template-grid">
            {templates.isPending
              ? Array.from({ length: 6 }, (_, i) => (
                  <li key={i}>
                    <Skeleton className="h-74.25 w-full rounded-xl" />
                  </li>
                ))
              : shown.map((tpl) => <TemplateCard key={tpl.slug} tpl={tpl} locale={locale} onUse={() => onUse(tpl)} />)}
          </ul>
        )}
        <p className="m-0 text-caption text-muted-foreground">
          <Trans>Templates are copied into your workspace, images included. You can change everything after.</Trans>
        </p>
      </div>
    </>
  )
}

export default function GalleryPage() {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const wanted = params.get("locale") as EmailTemplateLocale | null
  const fallback: EmailTemplateLocale = LOCALES.includes(i18n.locale as EmailTemplateLocale)
    ? (i18n.locale as EmailTemplateLocale)
    : "en"
  const [locale, setLocale] = useState<EmailTemplateLocale>(wanted && LOCALES.includes(wanted) ? wanted : fallback)
  const templates = useTemplates(locale)
  const [choice, setChoice] = useState<NewDesign | null>(null)
  const slug = params.get("template")
  const asked = slug ? templates.data?.find((x) => x.slug === slug) : undefined
  const unknown = !!slug && !!templates.data && !asked
  const gallery = useLocation().pathname.endsWith("/new")
  useHotkeys(
    {
      [DESIGN_KEYS.create]: () => setChoice("choose"),
      [DESIGN_KEYS.mine]: () => navigate("/broadcasts/designs"),
      [DESIGN_KEYS.gallery]: () => navigate("/broadcasts/designs/new"),
    },
    canManage && !choice
  )
  if (!canManage)
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid="design-gallery">
        <PageHeader title={t`Designs`} testId="designs-head" />
        <EmptyView
          className="flex-1"
          testId="designs-read-only"
          title={<Trans>E-mail designs</Trans>}
          text={<Trans>Owners and admins make e-mail designs and send broadcasts.</Trans>}
        />
      </div>
    )
  const open: NewDesign | null = choice ?? (asked ? { use: asked } : null)
  const close = () => {
    setChoice(null)
    if (slug) setParams({}, { replace: true })
  }
  const onNew = () => setChoice("choose")
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid="design-gallery">
      {unknown && (
        <Notice tone="warning" icon={TriangleAlertIcon} className="m-3 mb-0" data-testid="template-unknown">
          <p>
            <Trans>This server does not have the template “{slug}”. It may need a newer Yuva.</Trans>
          </p>
        </Notice>
      )}
      {gallery ? (
        <Gallery locale={locale} onLocale={setLocale} onUse={(tpl) => setChoice({ use: tpl })} onNew={onNew} />
      ) : (
        <Mine onNew={onNew} active={!open} />
      )}
      {open && (
        <NewDesignDialog
          key={open === "choose" ? "choose" : open.use.slug}
          mode={open}
          locale={locale}
          onClose={close}
        />
      )}
    </div>
  )
}
