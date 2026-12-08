import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { HourglassIcon, MessagesSquareIcon } from "lucide-react"
import { useState } from "react"

import { PublicNav } from "@/features/public/PublicNav"
import { Choices } from "@/components/Choices"
import { EmptyPage } from "@/components/EmptyPage"
import { Page } from "@/components/Page"
import { SectionNav } from "@/components/SectionNav"
import { PickSelect } from "@/components/PickSelect"
import { ScopeChip } from "@/components/ScopeChip"
import { Button } from "@/components/ui/button"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { useDiscussions } from "@/features/discussions/queries"
import { ConnectSite } from "@/features/docs/ConnectSite"
import { Discussions } from "@/features/docs/Discussions"
import { FromConversation } from "@/features/docs/FromConversation"
import { Pages } from "@/features/docs/Pages"
import { useDocsSites, useDocsSummary } from "@/features/docs/queries"
import { Queue } from "@/features/docs/Queue"
import { useDocsScope } from "@/features/docs/useDocsScope"
import { Notice } from "@/features/public/Notice"
import { useAddress } from "@/hooks/use-address"
import type { DiscussionTeamSort } from "@/lib/api"
import type { DiscussionFilters } from "@/lib/keys"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { hostOf } from "@/lib/source"

type View = "all" | "unanswered" | "pending" | "locked" | "hidden"

const FILTERS: Record<View, DiscussionFilters> = {
  all: {},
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
  const onPages = params.get("tab") === "pages"
  const place = { inbox_id: scope.inboxId || undefined, site: scope.site || undefined }
  const connected = useDocsSites(scope.inboxId, scope.days)
  const any = useDiscussions({ ...place, sort: "activity" })
  const nothing = connected.data?.length === 0 && any.data?.pages[0]?.items.length === 0
  const waiting = useDocsSummary(scope).data?.totals.pending_posts ?? 0
  const views: [View, string][] = [
    ["all", t`All`],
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
    ],
  })
  const empty: Record<View, React.ReactNode> = {
    all: <Trans>No discussions yet. Readers start them under your documentation pages.</Trans>,
    unanswered: <Trans>Every open discussion has an answer.</Trans>,
    pending: <Trans>Nothing is waiting for approval.</Trans>,
    locked: <Trans>No locked discussions.</Trans>,
    hidden: <Trans>No hidden discussions.</Trans>,
  }
  const site = sites.length > 1 && (
    <div className="w-48">
      <PickSelect
        label={t`Site`}
        value={scope.site || "all"}
        options={[["all", t`All sites`], ...sites.map((s): [string, string] => [s.origin, s.name || hostOf(s.origin)])]}
        onChange={(v) => set({ site: v === "all" ? "" : v })}
      />
    </div>
  )
  const tools = (
    <div className="flex flex-wrap items-center gap-2">
      <Choices label={t`Show`} value={view} options={views} onChange={(v) => set({ view: v === "all" ? "" : v })} />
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
      {site}
    </div>
  )
  return (
    <Page
      title={t`Public pages`}
      tabs={<PublicNav />}
      actions={<ActionMenu keys groups={[actions]} />}
      aside={
        !nothing && (
          <SectionNav
            title={t`Docs`}
            value={onPages ? "pages" : "discussions"}
            items={[
              ["discussions", t`Discussions`],
              ["pages", t`Pages`],
            ]}
            onChange={show}
          />
        )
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
      ) : (
        <>
          {onPages ? (
            <Pages scope={scope} sites={site} />
          ) : view === "pending" ? (
            <>
              {tools}
              <Queue scope={scope} />
            </>
          ) : (
            <>
              {waiting > 0 && (
                <Notice
                  icon={<HourglassIcon className="text-warn" />}
                  actions={
                    <Button variant="outline" size="sm" onClick={() => set({ view: "pending" })}>
                      <Trans>Review</Trans>
                    </Button>
                  }
                >
                  <Plural value={waiting} one="# post waiting for approval" other="# posts waiting for approval" />
                </Notice>
              )}
              <Discussions filters={{ ...place, ...FILTERS[view], sort }} empty={empty[view]} tools={tools} />
            </>
          )}
        </>
      )}
      {dialog === "from" && <FromConversation onClose={() => setDialog(undefined)} />}
      {dialog === "connect" && <ConnectSite onClose={() => setDialog(undefined)} />}
    </Page>
  )
}
