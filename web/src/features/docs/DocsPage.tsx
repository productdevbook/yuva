import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { CodeIcon, MessageSquarePlusIcon, XIcon } from "lucide-react"
import { useState } from "react"
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router"

import { DetailLayout } from "@/components/common/DetailLayout"
import { MoreMenu } from "@/components/common/MoreMenu"
import { DOCS_KEYS } from "@/components/common/ShortcutSheet"
import { FilterButton, FilterField, type ActiveFilter } from "@/components/shell/FilterChips"
import { PageHeader } from "@/components/shell/PageHeader"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { ThreadList, useViewText } from "@/features/docs/discussions/DiscussionsPane"
import { Thread } from "@/features/docs/discussions/ThreadPane"
import {
  THREAD_SORTS,
  THREAD_VIEWS,
  threadLink,
  useDiscussions,
  useThreadSort,
  useThreadView,
  type ThreadView,
} from "@/features/docs/discussions/queries"
import { DiscussionPanel } from "@/features/docs/discussions/DiscussionPanel"
import { QueueList } from "@/features/docs/discussions/QueuePane"
import { useThreadFilters } from "@/features/docs/DiscussionsTab"
import { FromDocsDialog } from "@/features/docs/FromDocs"
import { InstallDialog } from "@/features/docs/InstallDialog"
import { PagesTab } from "@/features/docs/PagesTab"
import { useDocsDays, useDocsSummary } from "@/features/docs/queries"
import { HelpShell } from "@/app/HelpShell"
import { DocsSitePicker, DocsSort, DocsWindow, usePickedSite } from "@/features/docs/Toolbar"
import { useInboxFilter } from "@/features/inbox/inboxFilter"
import { ideaLink } from "@/features/roadmap/queries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Discussion, DiscussionTeamSort } from "@/lib/api"

type DocsTabKey = "pages" | "discussions" | "queue"

function ThreadSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useLingui()
  return (
    <>
      <button
        type="button"
        aria-label={t`Close`}
        className="fixed inset-0 z-40 cursor-default bg-foreground/25"
        onClick={onClose}
        data-testid="docs-sheet-backdrop"
      />
      <aside
        role="region"
        aria-label={t`Discussion`}
        className="fixed inset-y-0 end-0 z-50 flex w-160 max-w-full flex-col border-s bg-card shadow-dialog"
        data-testid="docs-sheet"
      >
        <div className="flex shrink-0 justify-end px-3 pt-2">
          <Button variant="plain" size="icon-sm" onClick={onClose} aria-label={t`Close`} data-testid="docs-sheet-close">
            <XIcon />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-page phone:px-4">
          <Thread embedded discussionId={id} key={id} />
        </div>
      </aside>
    </>
  )
}

export function DocsPage({ tab }: { tab: DocsTabKey }) {
  const { t, i18n } = useLingui()
  const navigate = useNavigate()
  const location = useLocation()
  const { pathname, search } = location
  const { discussionId } = useParams()
  const [params, setParams] = useSearchParams()
  const [inboxId] = useInboxFilter()
  const [days] = useDocsDays()
  const site = usePickedSite(inboxId)
  const pending = useDocsSummary(inboxId, site, days).data?.totals.pending_posts ?? 0
  const filters = useThreadFilters()
  const [view, setView] = useThreadView()
  const [sort, setSort] = useThreadSort()
  const viewText = useViewText()
  const [filterOpen, setFilterOpen] = useState(false)
  const threads = useDiscussions(filters).data?.pages.flatMap((p) => p.items) ?? []
  const [dialog, setDialog] = useState<"from" | "install" | null>(null)
  const sheetId = tab === "discussions" ? "" : (params.get("thread") ?? "")
  const sheetHref = (id: string) => {
    const next = new URLSearchParams(search)
    next.set("thread", id)
    return `${pathname}?${next}`
  }
  const closeSheet = () =>
    setParams(
      (p) => {
        p.delete("thread")
        return p
      },
      { replace: true }
    )
  const queueLink = (d: Discussion) => (d.kind === "idea" && d.board_id ? ideaLink(d.board_id, d.id) : sheetHref(d.id))
  const detail = tab === "discussions" && !!discussionId
  const at = threads.findIndex((d) => d.id === discussionId)
  const step = (by: number) => {
    const next = threads[at + by]
    if (next) navigate(threadLink(next.id), { replace: true })
  }
  const fromQueue = (location.state as { from?: string } | null)?.from === "/docs/discussions/queue"
  const back = fromQueue
    ? { to: "/docs/discussions/queue", label: t`Waiting for approval` }
    : { to: "/docs/discussions", label: t`Discussions` }

  useHotkeys(
    {
      [DOCS_KEYS.pages]: () => navigate("/docs"),
      [DOCS_KEYS.discussions]: () => navigate("/docs/discussions"),
      [DOCS_KEYS.queue]: () => navigate("/docs/discussions/queue"),
      [DOCS_KEYS.fromConversation]: () => setDialog("from"),
      [DOCS_KEYS.install]: () => setDialog("install"),
    },
    !dialog
  )
  useHotkeys({ Escape: closeSheet }, !!sheetId && !dialog)
  useHotkeys(
    {
      [DOCS_KEYS.previousThread]: () => step(-1),
      [DOCS_KEYS.nextThread]: () => step(1),
      Escape: () => navigate(back.to),
    },
    detail && !dialog
  )

  const dialogs = (
    <>
      {dialog === "from" && <FromDocsDialog onClose={() => setDialog(null)} />}
      {dialog === "install" && <InstallDialog onClose={() => setDialog(null)} />}
    </>
  )
  const actions = (
    <MoreMenu
      actions={[
        {
          key: "from",
          label: <Trans>From a conversation</Trans>,
          icon: <MessageSquarePlusIcon aria-hidden />,
          shortcut: DOCS_KEYS.fromConversation,
          onClick: () => setDialog("from"),
          testId: "docs-from-conversation",
        },
        {
          key: "install",
          label: <Trans>How to add</Trans>,
          icon: <CodeIcon aria-hidden />,
          shortcut: DOCS_KEYS.install,
          onClick: () => setDialog("install"),
          testId: "docs-install",
        },
      ]}
    />
  )
  if (detail && discussionId)
    return (
      <DetailLayout
        testId="docs-home"
        panel={<DiscussionPanel id={discussionId} />}
        header={
          <PageHeader
            crumbs={[{ label: back.label, to: back.to, testId: "top-back" }, { label: t`Discussion` }]}
            actions={actions}
            testId="detail-header"
          />
        }
      >
        <Thread embedded discussionId={discussionId} key={discussionId} />
        {dialogs}
      </DetailLayout>
    )

  const empty = {
    all: <Trans>No discussions yet. Readers start them under your documentation pages.</Trans>,
    unanswered: <Trans>Every open discussion has an answer.</Trans>,
    pending: <Trans>Nothing is waiting for approval.</Trans>,
    locked: <Trans>No locked discussions.</Trans>,
    hidden: <Trans>No hidden discussions.</Trans>,
  }[view]
  const sortText: Record<DiscussionTeamSort, string> = {
    activity: t`Recent activity`,
    new: t`Newest`,
    top: t`Most votes`,
    votes: t`Most votes`,
  }
  const pendingText = new Intl.NumberFormat(i18n.locale).format(pending)
  const count = pending
  const chips: ActiveFilter[] =
    tab === "discussions"
      ? [
          ...(view !== "all"
            ? [{ key: "view", label: t`Show`, value: viewText[view], onRemove: () => setView("all") }]
            : []),
          ...(sort !== "activity"
            ? [{ key: "sort", label: t`Sort`, value: sortText[sort], onRemove: () => setSort("activity") }]
            : []),
        ]
      : []
  const crumbs =
    tab === "queue"
      ? [{ label: t`Discussions`, to: "/docs/discussions", testId: "top-back" }, { label: t`Waiting for approval` }]
      : [{ label: tab === "pages" ? t`Docs` : t`Discussions` }]
  return (
    <HelpShell
      view={tab === "pages" ? "docs" : "discussions"}
      testId="docs-home"
      headTestId="docs-head"
      crumbs={crumbs}
      scope={<DocsSitePicker look="chip" />}
      chips={chips}
      onClearChips={() => {
        setView("all")
        setSort("activity")
      }}
      actions={actions}
      filter={
        tab !== "queue" && (
          <FilterButton
            look="icon"
            panel="form"
            open={filterOpen}
            onOpenChange={setFilterOpen}
            active={chips.length}
            shortcut="F"
          >
            <div className="flex flex-col gap-2.5" data-testid="docs-toolbar">
              {tab === "pages" ? (
                <>
                  <FilterField label={<Trans>Ratings over</Trans>}>{() => <DocsWindow />}</FilterField>
                  <FilterField label={<Trans>Sort</Trans>}>{() => <DocsSort />}</FilterField>
                </>
              ) : (
                <>
                  <FilterField label={<Trans>Show</Trans>}>
                    {(id) => (
                      <NativeSelect
                        id={id}
                        size="sm"
                        value={view}
                        onChange={(e) => setView(e.target.value as ThreadView)}
                        className="w-44"
                        data-testid="thread-view"
                      >
                        {THREAD_VIEWS.map((v) => (
                          <NativeSelectOption key={v} value={v}>
                            {v === "pending" && pending > 0 ? `${viewText[v]} · ${pendingText}` : viewText[v]}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    )}
                  </FilterField>
                  <FilterField label={<Trans>Sort</Trans>}>
                    {(id) => (
                      <NativeSelect
                        id={id}
                        size="sm"
                        value={sort}
                        onChange={(e) => setSort(e.target.value as DiscussionTeamSort)}
                        className="w-44"
                        data-testid="thread-sort"
                      >
                        {THREAD_SORTS.map((x) => (
                          <NativeSelectOption key={x} value={x}>
                            {sortText[x]}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    )}
                  </FilterField>
                </>
              )}
            </div>
          </FilterButton>
        )
      }
      tools={
        tab === "discussions" &&
        pending > 0 && (
          <Button
            variant="plain"
            size="bar"
            className="text-warn phone:hidden"
            render={<Link to="/docs/discussions/queue" />}
            data-testid="docs-queue-link"
          >
            <Plural value={count} one="# post waiting for approval" other="# posts waiting for approval" />
          </Button>
        )
      }
    >
      {tab === "pages" && <PagesTab sheetHref={sheetHref} sheetOpen={!!sheetId} />}
      {tab === "discussions" && <ThreadList filters={filters} showPage keyboard={!dialog} selectable empty={empty} />}
      {tab === "queue" && <QueueList hrefOf={queueLink} keyboard={!sheetId && !dialog} />}
      {sheetId && <ThreadSheet id={sheetId} onClose={closeSheet} />}
      {dialogs}
    </HelpShell>
  )
}
