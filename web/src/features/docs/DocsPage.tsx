import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { CodeIcon, MessageSquarePlusIcon, XIcon } from "lucide-react"
import { useState } from "react"
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router"

import { DetailLayout } from "@/components/common/DetailLayout"
import { MoreMenu } from "@/components/common/MoreMenu"
import { DOCS_KEYS } from "@/components/common/shortcuts"
import { FilterField, type ActiveFilter } from "@/components/shell/FilterChips"
import { PageHeader } from "@/components/shell/PageHeader"
import { PlaceFrame } from "@/components/shell/PlaceFrame"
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
} from "@/features/docs/discussions/queries"
import { DiscussionPanel } from "@/features/docs/discussions/DiscussionPanel"
import { QueueList } from "@/features/docs/discussions/QueuePane"
import { useThreadFilters } from "@/features/docs/DiscussionsTab"
import { FromDocsDialog } from "@/features/docs/FromDocs"
import { InstallDialog } from "@/features/docs/InstallDialog"
import { PagesTab } from "@/features/docs/PagesTab"
import { useDocsDays, useDocsHref, useDocsSummary } from "@/features/docs/queries"
import { DocsSitePicker, DocsSort, DocsWindow, usePickedSite } from "@/features/docs/Toolbar"
import { useProductInbox } from "@/lib/products"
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
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-page-end phone:px-4">
          <Thread embedded discussionId={id} key={id} />
        </div>
      </aside>
    </>
  )
}

export function DocsPage({ tab }: { tab: DocsTabKey }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const location = useLocation()
  const { pathname, search } = location
  const { discussionId } = useParams()
  const href = useDocsHref()
  const [params, setParams] = useSearchParams()
  const inboxId = useProductInbox()
  const [days] = useDocsDays()
  const site = usePickedSite(inboxId)
  const pending = useDocsSummary(inboxId, site, days).data?.totals.pending_posts ?? 0
  const filters = useThreadFilters()
  const [view, setView] = useThreadView()
  const [sort, setSort] = useThreadSort()
  const viewText = useViewText()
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
    if (next) navigate(href(threadLink(next.id)), { replace: true })
  }
  const fromQueue = (location.state as { from?: string } | null)?.from === "/docs/discussions/queue"
  const back = fromQueue
    ? { to: href("/docs/discussions/queue"), label: t`Waiting for approval` }
    : { to: href("/docs/discussions"), label: t`Discussions` }

  useHotkeys(
    {
      [DOCS_KEYS.pages]: () => navigate(href("/docs")),
      [DOCS_KEYS.discussions]: () => navigate(href("/docs/discussions")),
      [DOCS_KEYS.queue]: () => navigate(href("/docs/discussions/queue")),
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
  const count = pending
  const chips: ActiveFilter[] =
    tab === "discussions" && sort !== "activity"
      ? [{ key: "sort", label: t`Sort`, value: sortText[sort], onRemove: () => setSort("activity") }]
      : []
  return (
    <PlaceFrame
      title={t`Docs`}
      crumbs={
        tab === "queue"
          ? [
              { label: t`Discussions`, to: href("/docs/discussions"), testId: "top-back" },
              { label: t`Waiting for approval` },
            ]
          : undefined
      }
      parts={
        tab === "queue"
          ? undefined
          : {
              label: t`Docs`,
              current: tab,
              items: [
                {
                  key: "pages",
                  label: t`Pages`,
                  to: href("/docs"),
                  title: t`Documentation pages on your own site. Help center articles are written here and hosted by Yuva.`,
                  testId: "help-nav-docs",
                },
                {
                  key: "discussions",
                  label: t`Discussions`,
                  to: href("/docs/discussions"),
                  testId: "help-nav-discussions",
                },
              ],
            }
      }
      width={tab === "pages" ? "panes" : "list"}
      testId="docs-home"
      headTestId="docs-head"
      chips={chips}
      actions={actions}
      states={
        tab === "discussions"
          ? {
              label: t`Discussions`,
              current: view,
              items: THREAD_VIEWS.map((v) => ({
                key: v,
                label: viewText[v],
                onSelect: () => setView(v),
                count: v === "pending" && pending > 0 ? pending : undefined,
                testId: `thread-view-${v}`,
              })),
            }
          : undefined
      }
      filter={
        tab === "pages" ? (
          <>
            <FilterField label={<Trans>Ratings over</Trans>}>{() => <DocsWindow />}</FilterField>
            <FilterField label={<Trans>Sort</Trans>}>{() => <DocsSort />}</FilterField>
          </>
        ) : tab === "discussions" ? (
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
        ) : undefined
      }
      tools={
        <>
          <DocsSitePicker />
          {tab === "discussions" && pending > 0 && (
            <Button
              variant="plain"
              size="bar"
              className="text-warn phone:hidden"
              render={<Link to={href("/docs/discussions/queue")} />}
              data-testid="docs-queue-link"
            >
              <Plural value={count} one="# post waiting for approval" other="# posts waiting for approval" />
            </Button>
          )}
        </>
      }
    >
      {tab === "pages" && <PagesTab sheetHref={sheetHref} sheetOpen={!!sheetId} />}
      {tab === "discussions" && (
        <ThreadList
          link={(d) => href(threadLink(d.id))}
          filters={filters}
          showPage
          keyboard={!dialog}
          selectable
          empty={empty}
        />
      )}
      {tab === "queue" && <QueueList hrefOf={queueLink} keyboard={!sheetId && !dialog} />}
      {sheetId && <ThreadSheet id={sheetId} onClose={closeSheet} />}
      {dialogs}
    </PlaceFrame>
  )
}
