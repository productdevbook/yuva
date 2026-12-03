import { useLingui } from "@lingui/react/macro"
import { useCallback, useState } from "react"
import { useLocation, useNavigate, useParams } from "react-router"

import { inboxRoot, useShell } from "@/app/shell"
import { useDetailsPanel } from "@/components/common/PropertiesPanel"
import { autoOpen, useAutoOpened } from "@/components/common/autoOpen"
import { ListDetail } from "@/components/common/ListDetail"
import { PreviewBar } from "@/components/common/PreviewBar"
import { DisplayMenu, useDisplay } from "@/components/shell/DisplayMenu"
import { FilterButton, FilterChips } from "@/components/shell/FilterChips"
import { PageHeader } from "@/components/shell/PageHeader"
import { ViewTabs, type ViewTab } from "@/components/shell/ViewTabs"
import { ChatView } from "@/features/conversation/ChatView"
import { FeedbackHome } from "@/features/feedback/FeedbackHome"
import { FeedbackPage } from "@/features/feedback/FeedbackPage"
import {
  ChatList,
  ListMenu,
  rememberChip,
  SHOWN_PROPERTIES,
  StartConversation,
  useChipLabels,
  useChips,
  useRememberedChip,
  type Chip,
} from "@/features/inbox/ChatList"
import { useInboxFilter } from "@/features/inbox/inboxFilter"
import { AssistantsPage } from "@/features/inbox/AssistantsPage"
import { ListFilterMenu, useActiveFilters, useListFilters, type Order } from "@/features/inbox/ListFilters"
import { useCounts } from "@/features/inbox/queries"
import { resetSourceFilter, useOrigin } from "@/features/inbox/SourceFilter"
import { MentionsPage } from "@/features/inbox/SidePanels"
import { useViews } from "@/features/inbox/views/queries"
import { useViewsMenu } from "@/features/inbox/views/ViewsMenu"
import { setRailView, useRailView } from "@/features/inbox/railView"
import { TriagePage } from "@/features/inbox/TriagePage"
import { useActiveView } from "@/features/inbox/views/useActiveView"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useIsPhone } from "@/hooks/use-media-query"
import { useViewing } from "@/lib/realtime"
import { useSession } from "@/lib/session"
import { isSupport, useInboxes } from "@/lib/workspace"

const PANEL_KEY = "contact-panel"

type Place = "mine" | "new" | "spam"

const MINE_TABS: Chip[] = ["mine", "teams", "waiting", "snoozed", "done", "all"]

function placeOfChip(chip: Chip): Place {
  return chip === "unassigned" ? "new" : chip === "spam" || chip === "trash" ? "spam" : "mine"
}

function readPanel() {
  try {
    return localStorage.getItem(PANEL_KEY) !== "closed"
  } catch {
    return true
  }
}

function usePanel() {
  const [open, setOpen] = useState(readPanel)
  const set = useCallback((v: boolean) => {
    setOpen(v)
    try {
      localStorage.setItem(PANEL_KEY, v ? "open" : "closed")
    } catch {
      // Storage can be blocked; the panel then stays as chosen for this page only.
    }
  }, [])
  return [open, set] as const
}

function backSearch(search: string) {
  const params = new URLSearchParams(search)
  params.delete("m")
  params.delete("compose")
  const out = params.toString()
  return out ? `?${out}` : ""
}

function useTabs(place: Place): ViewTab[] {
  const { t } = useLingui()
  const { apart, canManage } = useSession()
  const offered = useChips()
  const labels = useChipLabels()
  const counts = useCounts().data
  const [scope] = useInboxFilter()
  const root = inboxRoot(apart)
  const [origin] = useOrigin()
  const count: Partial<Record<Chip, number>> = scope
    ? {}
    : {
        mine: counts?.mine,
        unassigned: counts?.unassigned,
        teams: counts?.mine_teams,
        spam: counts?.spam,
        trash: canManage ? counts?.trash : undefined,
      }
  const keys =
    place === "mine"
      ? MINE_TABS.filter((k) => offered.includes(k))
      : place === "new"
        ? (["unassigned"] as Chip[])
        : (["spam", "trash"] as Chip[]).filter((k) => offered.includes(k))
  const tabs: ViewTab[] = keys.map((k) => ({
    key: k,
    label: k === "unassigned" ? t`Waiting for someone` : labels[k],
    to: k === "spam" || k === "trash" ? `${root}?box=${k}` : root,
    onSelect: () => {
      setRailView("conversations")
      if (k !== "spam" && k !== "trash") rememberChip(k)
    },
    count: count[k],
    testId: `page-view-${k}`,
  }))
  const outbound = scope ? (counts?.outbound_inboxes.find((c) => c.id === scope)?.count ?? 0) : (counts?.outbound ?? 0)
  if (place === "mine" && (outbound > 0 || origin === "outbound"))
    tabs.push({
      key: "outbound",
      label: t`Replies to mail we sent`,
      to: `${root}?origin=outbound&status=open`,
      onSelect: () => {
        setRailView("conversations")
        resetSourceFilter()
      },
      count: outbound,
      testId: "page-view-outbound",
    })
  return tabs
}

function InboxPage({ id }: { id: string | null }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { search } = useLocation()
  const { apart } = useSession()
  const phone = useIsPhone()
  const { wide, open: panel, set: setPanel } = useDetailsPanel(id, usePanel())
  const chip = useRememberedChip()
  const place = placeOfChip(chip)
  const products = (useInboxes().data ?? []).filter(isSupport)
  const [display, setDisplay] = useDisplay(`conversations:${place}`, {
    grouping: place === "mine" ? "status" : "none",
    ordering: place === "new" ? "oldest" : "newest",
    shown: [...SHOWN_PROPERTIES],
    emptyGroups: false,
  })
  const f = useListFilters(chip, display.ordering as Order)
  const activeFilters = useActiveFilters(f)
  const tabs = useTabs(place)
  const rail = useRailView()
  const labels = useChipLabels()
  const [filterOpen, setFilterOpen] = useState(false)
  const [starting, setStarting] = useState(false)
  const [pager, setPager] = useState<HTMLElement | null>(null)
  const [searchSlot, setSearchSlot] = useState<HTMLElement | null>(null)
  const [picked, setPicked] = useState(0)
  const [rowCount, setRowCount] = useState<number | null>(null)
  const views = useViewsMenu(f.filters, true)
  const { openShortcuts } = useShell()
  const saved = useViews().data?.find((v) => v.id === f.view.id)
  const placeTitle: Record<Place, string> = {
    mine: t`My conversations`,
    new: t`New`,
    spam: t`Spam and trash`,
  }
  const title = f.view.id ? (saved?.name ?? t`Conversations`) : placeTitle[place]
  const current = f.view.id ? "" : f.origin === "outbound" ? "outbound" : f.openOnly ? "" : chip
  const listPath = `${inboxRoot(apart)}${backSearch(search)}`
  const back =
    rail === "mentions"
      ? { label: t`Mentions`, to: "/mentions" }
      : rail === "assistants"
        ? { label: t`Assistants`, to: "/assistants" }
        : { label: title, to: listPath }
  useHotkeys({ Escape: () => navigate(back.to) }, !!id && picked === 0 && (phone || rail !== "conversations"))
  const linkTo = useCallback((next: string) => `/conversations/${next}${backSearch(search)}`, [search])
  const open = useCallback(
    (next: string, auto?: boolean) => navigate(linkTo(next), auto ? autoOpen : undefined),
    [navigate, linkTo]
  )
  const onSelecting = useCallback((n: number) => setPicked(n), [])
  const placeLabel = current && current !== "outbound" ? labels[current as Chip] : title
  const header = (
    <>
      <PageHeader
        size="pane"
        title={title}
        filter={
          <FilterButton
            look="icon"
            panel="form"
            open={filterOpen}
            onOpenChange={setFilterOpen}
            active={activeFilters.length}
            shortcut={id ? undefined : "F"}
          >
            <ListFilterMenu f={f} />
          </FilterButton>
        }
        display={
          <DisplayMenu
            look="icon"
            display={display}
            onChange={setDisplay}
            groupings={[
              { value: "status", label: t`Status` },
              ...(products.length > 1 ? [{ value: "product", label: t`Product` }] : []),
              { value: "none", label: t`No grouping` },
            ]}
            orderings={[
              { value: "newest", label: t`Newest first` },
              { value: "oldest", label: t`Waiting longest` },
              { value: "sla_due", label: t`Due first` },
            ]}
            properties={[
              { value: "product", label: t`Product` },
              { value: "labels", label: t`Labels` },
              { value: "sla", label: t`SLA` },
              { value: "assignee", label: t`Assignee` },
            ]}
          />
        }
        actions={<ListMenu>{views.items}</ListMenu>}
        primary={
          place === "spam" && !f.view.id
            ? undefined
            : { label: t`New conversation`, onClick: () => setStarting(true), testId: "new-conversation" }
        }
      />
      <ViewTabs tabs={tabs} current={current} label={title}>
        <div ref={setSearchSlot} className="flex items-center" />
      </ViewTabs>
      <FilterChips filters={activeFilters} onClear={f.clear} />
    </>
  )
  const detailHeader = phone ? undefined : (
    <PreviewBar
      pager={<div ref={setPager} className="flex items-center" />}
      onShortcuts={openShortcuts}
      details={{ open: panel, onToggle: () => setPanel(!panel) }}
      testId="detail-header"
    />
  )
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid="inbox-page">
      <ListDetail
        size="queue"
        open={!!id}
        back={back}
        testId="chats"
        list={
          <>
            {header}
            <ChatList
              f={f}
              display={display}
              currentId={id}
              onOpen={open}
              linkTo={linkTo}
              triage={place === "new"}
              pagerSlot={pager}
              searchSlot={searchSlot}
              place={placeLabel}
              onSelecting={onSelecting}
              autoOpen={!phone}
              onRows={setRowCount}
            />
          </>
        }
        detail={
          id && (
            <ChatView
              key={id}
              id={id}
              detail
              header={detailHeader}
              keys={picked === 0}
              triage={place === "new"}
              panel={panel}
              inlinePanel={wide}
              onPanel={setPanel}
            />
          )
        }
        listEmpty={rowCount === 0}
      />
      <StartConversation open={starting} onOpenChange={setStarting} />
      {views.dialogs}
    </div>
  )
}

export function ChatsPage({ section = "conversations" }: { section?: "conversations" | "feedback" }) {
  const { conversationId } = useParams()
  const { pathname } = useLocation()
  const id = conversationId ?? null
  const autoOpened = useAutoOpened()
  useViewing(autoOpened ? undefined : (id ?? undefined))

  if (section === "feedback") return id ? <FeedbackPage id={id} /> : <FeedbackHome />
  if (pathname === "/mentions") return <MentionsPage />
  if (pathname === "/assistants") return <AssistantsPage />
  return <InboxOrTriage id={id} />
}

function InboxOrTriage({ id }: { id: string | null }) {
  const chip = useRememberedChip()
  const view = useActiveView()
  const rail = useRailView()
  if (chip === "unassigned" && !view.id && rail === "conversations") return <TriagePage id={id} />
  return <InboxPage id={id} />
}
