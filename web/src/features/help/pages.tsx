import "@/features/help/i18n"
import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowUpRightIcon, EyeIcon, GlobeIcon, LoaderIcon } from "lucide-react"
import { useRef, useState } from "react"
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router"

import { InboxMark } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { MoreMenu } from "@/components/common/MoreMenu"
import { productColor } from "@/components/common/productColor"
import { PublishedChip } from "@/components/common/PublishedChip"
import { HELP_KEYS } from "@/components/common/shortcuts"
import { toast } from "@/components/common/Toast"
import { FilterField, type ActiveFilter } from "@/components/shell/FilterChips"
import { InlineSearch } from "@/components/shell/InlineSearch"
import { PlaceBody, PlaceFrame } from "@/components/shell/PlaceFrame"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { ArticlesTab, NewArticleForm, type ArticleState } from "@/features/help/ArticlesTab"
import { usePublishToggle } from "@/features/help/CenterBar"
import { CollectionsTab, type CollectionFormState } from "@/features/help/CollectionsTab"
import { CreateCenterDialog } from "@/features/help/CreateCenterDialog"
import { centerLink, useHelpCenter, useHelpCenters, useHelpCollections, useHelpPreview } from "@/features/help/queries"
import { ReportTab } from "@/features/help/ReportTab"
import { SettingsTab } from "@/features/help/SettingsTab"
import { collectionName, ErrorLine } from "@/features/help/text"
import { useProductInbox } from "@/lib/products"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { HelpCenter, Inbox } from "@/lib/api"
import { useSession } from "@/lib/session"
import { isSupport, useInboxes } from "@/lib/workspace"

export { ArticleEditorPage } from "@/features/help/ArticleEditor"

const TABS = ["articles", "collections", "report", "settings"] as const
type Tab = (typeof TABS)[number]

function useCenterChoice() {
  const inboxId = useProductInbox()
  const inboxes = useInboxes()
  const centers = useHelpCenters()
  const groups = (inboxes.data ?? [])
    .filter((inbox) => isSupport(inbox) && (!inboxId || inbox.id === inboxId))
    .map((inbox) => ({ inbox, center: centers.data?.find((c) => c.inbox_id === inbox.id) }))
  return { groups, pending: inboxes.isPending || centers.isPending, error: centers.error }
}

function useCreateCenter() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const [creating, setCreating] = useState<Inbox | null>(null)
  const dialog = creating && (
    <CreateCenterDialog
      inboxId={creating.id}
      inboxName={creating.name}
      onClose={() => setCreating(null)}
      onCreated={(c) => {
        setCreating(null)
        toast(t`Help center created. Write the first article, then publish it.`)
        navigate(centerLink(c.id))
      }}
    />
  )
  return [setCreating, dialog] as const
}

export function HelpHome() {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const { groups, pending, error } = useCenterChoice()
  const [create, dialog] = useCreateCenter()
  const tab = useSearchParams()[0].get("tab") ?? undefined
  const only = groups.length === 1 ? groups[0] : undefined
  if (only?.center) return <Navigate to={centerLink(only.center.id, tab)} replace />
  const fmt = new Intl.NumberFormat(i18n.locale)
  return (
    <PlaceFrame title={t`Help center`} testId="help-home" headTestId="help-head">
      {pending ? (
        <div aria-busy="true">
          <ListSkeleton rows={3} />
        </div>
      ) : error ? (
        <EmptyView title={<ErrorLine error={error} />} />
      ) : groups.length === 0 ? (
        <EmptyView testId="help-empty" title={<Trans>No inbox to show a help center for.</Trans>} />
      ) : only ? (
        <EmptyView
          title={
            canManage ? (
              <Trans>No help center yet</Trans>
            ) : (
              <span data-testid="help-none">
                <Trans>No help center yet. Owners and admins create it.</Trans>
              </span>
            )
          }
          primary={
            canManage
              ? {
                  label: t`Create help center`,
                  onClick: () => create(only.inbox),
                  testId: "create-help-center-open",
                }
              : undefined
          }
        />
      ) : (
        <ul className="m-0 flex list-none flex-col p-0" aria-label={t`Help center`} data-testid="help-centers">
          {groups.map(({ inbox, center }) => (
            <ListRow
              key={inbox.id}
              rowId={inbox.id}
              to={center && `${centerLink(center.id)}?product=${inbox.id}`}
              icon={<InboxMark name={inbox.name} color={productColor(inbox)} className="size-4 text-nano" />}
              title={inbox.name}
              secondary={center ? center.name : undefined}
              labels={center && <PublishedChip published={center.published} title={center.name} />}
              date={center && fmt.format(center.counts.articles)}
              action={
                !center &&
                canManage && (
                  <Button variant="line" size="bar" onClick={() => create(inbox)} data-testid="help-nav-create">
                    <Trans>Create help center</Trans>
                  </Button>
                )
              }
              testId="help-center-row"
            />
          ))}
        </ul>
      )}
      {dialog}
    </PlaceFrame>
  )
}

function PreviewDialog({ center, onClose }: { center: HelpCenter; onClose: () => void }) {
  const { t } = useLingui()
  const preview = useHelpPreview(center.id, true)
  const html = preview.data ? `<base target="_blank">${preview.data}` : undefined
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="h-dialog grid-rows-head-body sm:max-w-4xl" data-testid="help-preview-dialog">
        <DialogHeader>
          <DialogTitle>
            <Trans>Preview</Trans>
          </DialogTitle>
          <DialogDescription>
            {center.published ? (
              <Trans>The help center as visitors see it now. Drafts are left out.</Trans>
            ) : (
              <Trans>The help center is not published. Only your team sees this.</Trans>
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="relative min-h-0 overflow-hidden rounded-panel border bg-background">
          {preview.isPending && (
            <div className="grid h-full place-items-center text-faint">
              <LoaderIcon className="animate-spin" />
            </div>
          )}
          {preview.error && <ErrorLine error={preview.error} className="p-4" />}
          {html && (
            <iframe
              title={t`Preview of ${center.name}`}
              srcDoc={html}
              sandbox="allow-popups allow-popups-to-escape-sandbox"
              className="size-full bg-white"
              data-testid="help-preview-frame"
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function CenterPane() {
  const { t, i18n } = useLingui()
  const { centerId = "" } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const center = useHelpCenter(centerId)
  const { canManage } = useSession()
  const inboxFilter = useProductInbox()
  const collections = useHelpCollections(centerId).data ?? []
  const [preview, setPreview] = useState(false)
  const [creating, setCreating] = useState<{ title: string; collectionId: string } | null>(null)
  const [colForm, setColForm] = useState<CollectionFormState>(params.get("new") ? {} : null)
  const search = useRef<HTMLInputElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const raw = params.get("tab")
  const tab: Tab =
    raw === "drafts"
      ? "articles"
      : TABS.includes(raw as Tab) && (raw !== "settings" || canManage)
        ? (raw as Tab)
        : "articles"
  const q = params.get("q") ?? ""
  const rawState = raw === "drafts" ? "draft" : params.get("state")
  const state: ArticleState = rawState === "published" || rawState === "draft" ? rawState : ""
  const picked = params.get("collection") ?? ""
  const set = (key: string, value: string) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p)
        if (value) next.set(key, value)
        else next.delete(key)
        if (next.get("tab") === "drafts") next.delete("tab")
        return next
      },
      { replace: true }
    )
  const setTab = (v: Tab) => navigate(centerLink(centerId, v === "articles" ? undefined : v), { replace: true })
  const c = center.data
  const listing = tab === "articles"
  const pub = usePublishToggle(centerId, c?.published)
  const togglePublish = pub.toggle
  const busy = !!creating || !!colForm || preview

  useHotkeys(
    {
      [HELP_KEYS.articles]: () => setTab("articles"),
      [HELP_KEYS.collections]: () => setTab("collections"),
      [HELP_KEYS.report]: () => setTab("report"),
      ...(canManage ? { [HELP_KEYS.settings]: () => setTab("settings") } : {}),
      [HELP_KEYS.preview]: () => setPreview(true),
      ...(listing
        ? {
            [HELP_KEYS.newArticle]: () => setCreating({ title: "", collectionId: picked }),
            [HELP_KEYS.search]: () => search.current?.focus(),
            "/": () => search.current?.focus(),
          }
        : {}),
      ...(tab === "collections" ? { [HELP_KEYS.newCollection]: () => setColForm({}) } : {}),
      ...(c?.published ? { [HELP_KEYS.openPage]: () => window.open(c.url, "_blank", "noopener,noreferrer") } : {}),
      ...(canManage && c ? { [HELP_KEYS.publishCenter]: togglePublish } : {}),
    },
    !!c && !busy
  )

  if (inboxFilter && c && c.inbox_id !== inboxFilter) return <Navigate to="/knowledge" replace />

  const parts = {
    label: t`Help center`,
    current: tab,
    items: [
      {
        key: "articles",
        label: t`Articles`,
        to: centerLink(centerId),
        count: c?.counts.articles,
        testId: "help-nav-articles",
      },
      {
        key: "collections",
        label: t`Collections`,
        to: centerLink(centerId, "collections"),
        testId: "help-nav-collections",
      },
      { key: "report", label: t`Search gaps`, to: centerLink(centerId, "report"), testId: "help-nav-report" },
      ...(canManage
        ? [{ key: "settings", label: t`Settings`, to: centerLink(centerId, "settings"), testId: "help-nav-settings" }]
        : []),
    ],
  }
  if (!c)
    return (
      <PlaceFrame title={t`Help center`} parts={parts} testId={center.isPending ? undefined : "help-center-error"}>
        {center.isPending ? (
          <div aria-busy="true">
            <ListSkeleton rows={3} />
          </div>
        ) : (
          <EmptyView title={<ErrorLine error={center.error} />} />
        )}
      </PlaceFrame>
    )

  const anyFilter = !!(q || state || picked)
  const clearFilters = () => setParams(new URLSearchParams(), { replace: true })
  const prefer = [i18n.locale, c.default_locale]
  const centerName = c.name
  const stateNames = { published: t`Published`, draft: t`Drafts` }
  const pickedCollection = collections.find((x) => x.id === picked)
  const chips: ActiveFilter[] =
    listing && pickedCollection
      ? [
          {
            key: "collection",
            label: t`Collection`,
            value: collectionName(pickedCollection, ...prefer),
            onRemove: () => set("collection", ""),
          },
        ]
      : []
  return (
    <PlaceFrame
      title={t`Help center`}
      parts={parts}
      testId="help-center"
      headTestId="help-head"
      scrollRef={scroller}
      tools={
        <PublishedChip published={c.published} title={centerName} testId="help-published">
          <span className="sr-only" data-testid="help-center-name">
            {centerName}
          </span>
        </PublishedChip>
      }
      chips={chips}
      onClearChips={clearFilters}
      states={
        listing
          ? {
              label: t`Status`,
              current: state,
              items: (["", "published", "draft"] as const).map((v) => ({
                key: v,
                label: v ? stateNames[v] : t`Every status`,
                onSelect: () => set("state", v),
                testId: `help-state-${v || "all"}`,
              })),
            }
          : undefined
      }
      filter={
        listing &&
        collections.length > 0 && (
          <FilterField label={<Trans>Collection</Trans>}>
            {(id) => (
              <NativeSelect
                id={id}
                size="sm"
                value={picked}
                onChange={(e) => set("collection", e.target.value)}
                className="w-48"
                data-testid="help-collection"
              >
                <NativeSelectOption value="">{t`Every collection`}</NativeSelectOption>
                {collections.map((x) => (
                  <NativeSelectOption key={x.id} value={x.id}>
                    {collectionName(x, ...prefer)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
          </FilterField>
        )
      }
      actions={
        <MoreMenu
          actions={[
            {
              key: "preview",
              label: <Trans>Preview</Trans>,
              icon: <EyeIcon aria-hidden />,
              shortcut: HELP_KEYS.preview,
              onClick: () => setPreview(true),
              testId: "help-preview",
            },
            c.published && {
              key: "open",
              label: <Trans>View site</Trans>,
              icon: <ArrowUpRightIcon aria-hidden className="rtl:-scale-x-100" />,
              shortcut: HELP_KEYS.openPage,
              href: c.url,
              testId: "help-open-public",
            },
            canManage && {
              key: "publish",
              label: c.published ? <Trans>Unpublish</Trans> : <Trans>Publish</Trans>,
              icon: <GlobeIcon aria-hidden />,
              shortcut: HELP_KEYS.publishCenter,
              disabled: pub.pending,
              onClick: togglePublish,
              separated: true,
              testId: "help-publish",
            },
          ]}
        />
      }
      primary={
        listing && !creating
          ? {
              label: t`New article`,
              onClick: () => setCreating({ title: "", collectionId: picked }),
              testId: "new-article",
            }
          : tab === "collections" && !colForm
            ? { label: t`New collection`, onClick: () => setColForm({}), testId: "new-collection" }
            : undefined
      }
      search={
        listing && (
          <InlineSearch
            value={q}
            onChange={(v) => set("q", v)}
            inputRef={search}
            placeholder={t`Search articles…`}
            label={t`Search titles`}
            testId="help-article-search"
          />
        )
      }
    >
      <ErrorLine error={pub.error} className="px-4 pt-3 phone:px-3" />
      {listing && (
        <div className="flex min-h-full min-w-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            {creating && (
              <div className="px-4 pt-3 phone:px-3">
                <NewArticleForm
                  key={creating.title}
                  center={c}
                  collections={collections}
                  collectionId={creating.collectionId}
                  initialTitle={creating.title}
                  onClose={() => setCreating(null)}
                />
              </div>
            )}
            <ArticlesTab
              key={c.id}
              center={c}
              state={state}
              collection={picked}
              q={q}
              active={!busy}
              scroller={scroller}
              onClear={anyFilter ? clearFilters : undefined}
            />
          </div>
        </div>
      )}
      {tab === "collections" && <CollectionsTab center={c} form={colForm} onForm={setColForm} />}
      {tab === "report" && (
        <PlaceBody>
          <ReportTab
            center={c}
            onWrite={(title) => {
              setCreating({ title, collectionId: "" })
              setTab("articles")
            }}
          />
        </PlaceBody>
      )}
      {tab === "settings" && canManage && (
        <PlaceBody>
          <SettingsTab center={c} />
        </PlaceBody>
      )}
      {pub.dialog}
      {preview && <PreviewDialog center={c} onClose={() => setPreview(false)} />}
    </PlaceFrame>
  )
}
