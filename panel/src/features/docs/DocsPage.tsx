import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { LinkIcon, MessagesSquareIcon } from "lucide-react"
import { useRef, useState } from "react"

import { EmptyPage } from "@/components/EmptyPage"
import { ListFrame, ListSearch, ListTabs, ListTools } from "@/components/List"
import { Page } from "@/components/Page"
import { PageTabs } from "@/components/PageTabs"
import { PanelDialog } from "@/components/PanelDialog"
import { ScopeChip } from "@/components/ScopeChip"
import { Button } from "@/components/ui/button"
import { useDiscussions } from "@/features/discussions/queries"
import { ConnectSite } from "@/features/docs/ConnectSite"
import { Discussions } from "@/features/docs/Discussions"
import { DocsBottom } from "@/features/docs/DocsBottom"
import { DocsTop } from "@/features/docs/DocsTop"
import { FromConversation } from "@/features/docs/FromConversation"
import { Pages, PagesTotals } from "@/features/docs/Pages"
import { useDocsSites, useDocsSummary } from "@/features/docs/queries"
import { Queue } from "@/features/docs/Queue"
import { useDocsScope } from "@/features/docs/useDocsScope"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { ANY, FilterChips, ListFilter, type FilterField } from "@/features/public/ListFilter"
import { useGo } from "@/features/public/useGo"
import { useAddress } from "@/hooks/use-address"
import { useDebounced } from "@/hooks/use-debounced"
import type { DiscussionTeamSort } from "@/lib/api"
import type { DiscussionFilters } from "@/lib/keys"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { hostOf } from "@/lib/source"

type View = "all" | "mine" | "unanswered" | "pending" | "locked" | "hidden"

const FILTERS: Record<View, DiscussionFilters> = {
  all: {},
  mine: { assignee: "me" },
  unanswered: { state: "published", answered: false, locked: false },
  pending: { pending: true },
  locked: { locked: true },
  hidden: { state: "hidden" },
}

export function DocsPage() {
  const { t, i18n } = useLingui()
  const { params, set } = useAddress()
  const { at } = useGo()
  const { sites, ...scope } = useDocsScope()
  const [dialog, setDialog] = useState<"from" | "connect" | "sites">()
  const input = useRef<HTMLInputElement>(null)
  const onPages = params.get("tab") === "pages"
  const place = { inbox_id: scope.inboxId || undefined, site: scope.site || undefined }
  const connected = useDocsSites(scope.inboxId, scope.days)
  const any = useDiscussions({ ...place, sort: "activity" })
  const nothing = connected.data?.length === 0 && any.data?.pages[0]?.items.length === 0
  const waiting = useDocsSummary(scope).data?.totals.pending_posts ?? 0
  const views: [View, string][] = [
    ["unanswered", t`Unanswered`],
    ["all", t`All`],
    ["mine", t`Assigned to me`],
    ["pending", t`Waiting for approval`],
    ["locked", t`Locked`],
    ["hidden", t`Hidden`],
  ]
  const view = views.find(([v]) => v === params.get("view"))?.[0] ?? "unanswered"
  const pick = (v: View) => set({ view: v === "unanswered" ? "" : v })
  const sorts: [DiscussionTeamSort, string][] = [
    ["activity", t`Recent activity`],
    ["new", t`Newest`],
    ["top", t`Most votes`],
  ]
  const sort = sorts.find(([s]) => s === params.get("sort"))?.[0] ?? "activity"
  const show = (tab: string) => set({ tab: tab === "pages" ? tab : "", sort: "", view: "" })
  const actions: PageAction[] = [
    { id: "docs-from", label: t`Start from a conversation`, keys: "c", run: () => setDialog("from") },
    { id: "docs-connect", label: t`Connect a site`, keys: "i", run: () => setDialog("connect") },
    { id: "docs-sites", label: t`Sites and ratings`, run: () => setDialog("sites") },
  ]
  usePageActions({
    title: t`Docs`,
    actions: [
      ...actions,
      { id: "docs-discussions", label: t`Discussions`, keys: "1", run: () => show("") },
      { id: "docs-pages", label: t`Pages`, keys: "2", run: () => show("pages") },
      { id: "docs-search", label: t`Search discussions`, run: () => input.current?.focus() },
    ],
  })
  const empty: Record<View, React.ReactNode> = {
    mine: <Trans>No discussion is assigned to you.</Trans>,
    all: <Trans>No discussions yet. Readers start them under your documentation pages.</Trans>,
    unanswered: <Trans>Every open discussion has an answer.</Trans>,
    pending: <Trans>Nothing is waiting for approval.</Trans>,
    locked: <Trans>No locked discussions.</Trans>,
    hidden: <Trans>No hidden discussions.</Trans>,
  }
  const counts = connected.data ?? []
  const unanswered = counts.reduce((n, s) => n + s.unanswered_threads, 0)
  const pageCount = counts.reduce((n, s) => n + s.pages, 0)
  const q = params.get("q") ?? ""
  const needle = useDebounced(q.trim(), 300)
  const fields: FilterField[] = [
    {
      key: "view",
      label: t`Show`,
      value: view === "unanswered" || view === "all" ? ANY : view,
      options: [
        [ANY, t`Every discussion`],
        ...views
          .filter(([v]) => v !== "unanswered" && v !== "all")
          .map(([v, name]): [string, string] => [
            v,
            v === "pending" && waiting ? `${name} (${i18n.number(waiting)})` : name,
          ]),
      ],
      onChange: (v: string) => pick(v === ANY ? "unanswered" : (v as View)),
    },
    ...(sites.length > 1
      ? [
          {
            key: "site",
            label: t`Site`,
            value: scope.site || ANY,
            options: [
              [ANY, t`All sites`],
              ...sites.map((s): [string, string] => [s.origin, s.name || hostOf(s.origin)]),
            ],
            onChange: (v: string) => set({ site: v === ANY ? "" : v }),
          } satisfies FilterField,
        ]
      : []),
    ...(view !== "pending"
      ? [
          {
            key: "sort",
            label: t`Sort`,
            value: sort === "activity" ? ANY : sort,
            options: sorts.map(([s, name]): [string, string] => [s === "activity" ? ANY : s, name]),
            onChange: (v: string) => set({ sort: v === ANY ? "" : v }),
          } satisfies FilterField,
        ]
      : []),
  ]
  const head = (
    <>
      <ListTabs
        label={t`Show`}
        current={view === "unanswered" ? view : "all"}
        tabs={views.slice(0, 2).map(([v, name]) => ({
          key: v,
          label: name,
          count: v === "unanswered" ? unanswered : undefined,
          onPick: () => pick(v),
        }))}
      />
      <ListTools>
        <ListSearch input={input} label={t`Search discussions`} value={q} onChange={(v) => set({ q: v })} />
        <ListFilter fields={fields} />
      </ListTools>
      <FilterChips fields={fields} onClear={() => set({ q: "", site: "", sort: "", view: "" })} />
    </>
  )
  return (
    <Page
      title={t`Docs`}
      nav={
        !nothing && (
          <PageTabs
            label={t`Docs`}
            current={onPages ? "pages" : "discussions"}
            tabs={[
              { key: "discussions", to: at("/docs"), label: t`Discussions`, count: unanswered },
              { key: "pages", to: at("/docs", { tab: "pages" }), label: t`Pages`, count: pageCount },
            ].map((tab) => ({
              ...tab,
              count: tab.count > 0 && <span className="y-bd">{i18n.number(tab.count)}</span>,
            }))}
          />
        )
      }
      sub={
        !nothing && (
          <span>
            <Trans>Readers’ votes, feedback and discussions on your documentation pages</Trans>
            {" · "}
            <Plural value={sites.length} one="# site" other="# sites" />
          </span>
        )
      }
      actions={
        <>
          <Button variant="outline" title={`${t`Connect a site`} (i)`} onClick={() => setDialog("connect")}>
            <LinkIcon aria-hidden className="y-i" size={16} />
            <Trans>Connect a site</Trans>
          </Button>
          <ActionMenu keys groups={[actions.filter((a) => a.id !== "docs-connect")]} />
        </>
      }
      page="Docs"
    >
      {nothing ? (
        <>
          <ScopeChip />
          <EmptyPage
            icon={<MessagesSquareIcon />}
            title={<Trans>Answer readers where they get stuck</Trans>}
            text={
              <Trans>
                Add ratings and questions under the documentation on your own site. They arrive here with the page they
                are about.
              </Trans>
            }
            action={
              <Button title="i" onClick={() => setDialog("connect")}>
                <Trans>Connect a site</Trans>
              </Button>
            }
          />
        </>
      ) : onPages ? (
        <>
          <Pages scope={scope} />
        </>
      ) : (
        <>
          {view === "pending" ? (
            <ListFrame>
              {head}
              <div className="p-4">
                <Queue scope={scope} />
              </div>
            </ListFrame>
          ) : (
            <Discussions
              filters={{ ...place, ...FILTERS[view], sort, q: needle || undefined }}
              empty={needle ? <Trans>No discussion matches.</Trans> : empty[view]}
              head={head}
            />
          )}
        </>
      )}
      {dialog === "from" && <FromConversation onClose={() => setDialog(undefined)} />}
      {dialog === "connect" && <ConnectSite onClose={() => setDialog(undefined)} />}
      {dialog === "sites" && (
        <PanelDialog
          title={<Trans>Sites and ratings</Trans>}
          onClose={() => setDialog(undefined)}
          className="sm:max-w-[640px]"
        >
          <div className="flex flex-col gap-4">
            <PagesTotals scope={scope} />
            <DocsTop scope={scope} />
            <DocsBottom
              scope={scope}
              onPages={() => {
                setDialog(undefined)
                show("pages")
              }}
            />
          </div>
        </PanelDialog>
      )}
    </Page>
  )
}
