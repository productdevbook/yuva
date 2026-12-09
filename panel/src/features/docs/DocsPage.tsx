import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { MessageSquarePlusIcon, MessagesSquareIcon, PlusIcon } from "lucide-react"
import { useRef, useState } from "react"

import { PublicNav } from "@/features/public/PublicNav"
import { BackButton } from "@/components/BackButton"
import { EmptyPage } from "@/components/EmptyPage"
import { Page } from "@/components/Page"
import { PickSelect } from "@/components/PickSelect"
import { ScopeChip } from "@/components/ScopeChip"
import { SearchField } from "@/components/SearchField"
import { Button } from "@/components/ui/button"
import { useDiscussions } from "@/features/discussions/queries"
import { ConnectSite } from "@/features/docs/ConnectSite"
import { Discussions } from "@/features/docs/Discussions"
import { DocsBottom } from "@/features/docs/DocsBottom"
import { DocsTop } from "@/features/docs/DocsTop"
import { FromConversation } from "@/features/docs/FromConversation"
import { Pages } from "@/features/docs/Pages"
import { useDocsSites, useDocsSummary } from "@/features/docs/queries"
import { Queue } from "@/features/docs/Queue"
import { useDocsScope } from "@/features/docs/useDocsScope"
import { Box } from "@/features/public/Box"
import { ViewTabs } from "@/features/public/ViewTabs"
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
  const { t } = useLingui()
  const { params, set } = useAddress()
  const { sites, ...scope } = useDocsScope()
  const [dialog, setDialog] = useState<"from" | "connect">()
  const input = useRef<HTMLInputElement>(null)
  const onPages = params.get("tab") === "pages"
  const place = { inbox_id: scope.inboxId || undefined, site: scope.site || undefined }
  const connected = useDocsSites(scope.inboxId, scope.days)
  const any = useDiscussions({ ...place, sort: "activity" })
  const nothing = connected.data?.length === 0 && any.data?.pages[0]?.items.length === 0
  const waiting = useDocsSummary(scope).data?.totals.pending_posts ?? 0
  const views: [View, string][] = [
    ["all", t`All`],
    ["mine", t`Assigned to me`],
    ["unanswered", t`Unanswered`],
    ["pending", t`Waiting for approval`],
    ["locked", t`Locked`],
    ["hidden", t`Hidden`],
  ]
  const view = views.find(([v]) => v === params.get("view"))?.[0] ?? "all"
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
  const site = sites.length > 1 && (
    <div className="w-44">
      <PickSelect
        label={t`Site`}
        value={scope.site || "all"}
        options={[["all", t`All sites`], ...sites.map((s): [string, string] => [s.origin, s.name || hostOf(s.origin)])]}
        onChange={(v) => set({ site: v === "all" ? "" : v })}
      />
    </div>
  )
  const counts = connected.data ?? []
  const unanswered = counts.reduce((n, s) => n + s.unanswered_threads, 0)
  const bar = (
    <ViewTabs
      label={t`Show`}
      value={view}
      onChange={(v) => set({ view: v === "all" ? "" : v })}
      views={views.map(([v, name]) => [
        v,
        name,
        v === "unanswered" ? unanswered : v === "pending" ? waiting : undefined,
      ])}
    />
  )
  const side = (
    <>
      {site}
      {view !== "pending" && (
        <div className="w-40">
          <PickSelect
            label={t`Sort`}
            value={sort}
            options={sorts}
            onChange={(s) => set({ sort: s === "activity" ? "" : s })}
          />
        </div>
      )}
    </>
  )
  const q = params.get("q") ?? ""
  const needle = useDebounced(q.trim(), 300)
  return (
    <Page
      title={t`Public pages`}
      heading={t`Docs`}
      tabs={<PublicNav />}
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
          <Button variant="outline" title={`${t`Start from a conversation`} (c)`} onClick={() => setDialog("from")}>
            <MessageSquarePlusIcon data-icon="inline-start" />
            <Trans>Start from a conversation</Trans>
          </Button>
          <Button title={`${t`Connect a site`} (i)`} onClick={() => setDialog("connect")}>
            <PlusIcon data-icon="inline-start" />
            <Trans>Connect a site</Trans>
          </Button>
        </>
      }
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
          <BackButton onClick={() => show("")}>
            <Trans>Discussions</Trans>
          </BackButton>
          <Pages scope={scope} sites={site} />
        </>
      ) : (
        <>
          <DocsTop scope={scope} onView={(v) => set({ view: v })} />
          <SearchField input={input} label={t`Search discussions`} value={q} onChange={(v) => set({ q: v })} />
          {view === "pending" ? (
            <Box bar={bar} side={side}>
              <div className="p-4">
                <Queue scope={scope} />
              </div>
            </Box>
          ) : (
            <Discussions
              filters={{ ...place, ...FILTERS[view], sort, q: needle || undefined }}
              empty={needle ? <Trans>No discussion matches.</Trans> : empty[view]}
              bar={bar}
              side={side}
            />
          )}
          <DocsBottom scope={scope} onPages={() => show("pages")} />
        </>
      )}
      {dialog === "from" && <FromConversation onClose={() => setDialog(undefined)} />}
      {dialog === "connect" && <ConnectSite onClose={() => setDialog(undefined)} />}
    </Page>
  )
}
