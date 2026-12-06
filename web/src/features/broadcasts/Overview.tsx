import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { MegaphoneIcon } from "lucide-react"
import { useLayoutEffect, useMemo, useRef, useState } from "react"
import { Link, useNavigate } from "react-router"

import { ErrorLine } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { GroupHeader } from "@/components/common/GroupHeader"
import { ListRow, type RowCheck } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { BROADCAST_KEYS, SHORTCUTS } from "@/components/common/shortcuts"
import { formatRelative, formatShort, useEnumText } from "@/components/common/text"
import { FilterField, type ActiveFilter } from "@/components/shell/FilterChips"
import { InlineSearch } from "@/components/shell/InlineSearch"
import { PlaceFrame } from "@/components/shell/PlaceFrame"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { isActive, useBroadcastAction, useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { broadcastLink } from "@/features/broadcasts/link"
import { BroadcastBulkBar, deletable } from "@/features/broadcasts/BroadcastBulk"
import { broadcastWhen } from "@/features/broadcasts/BroadcastList"
import {
  keyHint,
  progressOf,
  BroadcastProgress,
  StateBadge,
  StateDot,
  StatusNotice,
  useBroadcastsStatus,
  useNumber,
  usePercent,
} from "@/features/broadcasts/BroadcastParts"
import {
  inView,
  rememberedList,
  rememberList,
  SenderLine,
  useBroadcastCounts,
  useClosedGroups,
  useViewNames,
  VIEWS,
  withParam,
  type BroadcastView,
} from "@/features/broadcasts/BroadcastsFrame"
import { NewBroadcastForm } from "@/features/broadcasts/NewBroadcastForm"
import { useLists } from "@/features/broadcasts/queries"
import { useListCursor } from "@/features/inbox/listCursor"
import { useAddress } from "@/hooks/use-address"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useSelection } from "@/hooks/use-selection"
import type { Broadcast, BroadcastState, MailingList } from "@/lib/api"
import { useProductInbox } from "@/lib/products"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

const STATES: BroadcastState[] = ["sending", "preparing", "paused", "scheduled", "draft", "sent", "cancelled", "failed"]

function viewOfParams(params: URLSearchParams): BroadcastView {
  const tab = params.get("tab") as BroadcastView | null
  return tab && VIEWS.includes(tab) ? tab : "all"
}

function Row({
  b,
  lists,
  cursor,
  check,
  onOpen,
}: {
  b: Broadcast
  lists: Map<string, MailingList>
  cursor: boolean
  check?: RowCheck
  onOpen: () => void
}) {
  const { t, i18n } = useLingui()
  const percent = usePercent()
  const inbox = (useInboxes().data ?? []).find((i) => i.id === b.inbox_id)
  const c = b.counts
  const names = b.audience.list_ids.map((id) => lists.get(id)?.name).filter(Boolean)
  const listed = b.audience.list_ids.reduce((n, id) => n + (lists.get(id)?.counts.subscribed ?? 0), 0)
  const at = broadcastWhen(b)
  const n = c.recipients > 0 ? c.recipients : listed
  const sent = c.sent > 0
  const clicked = sent ? percent(c.clicked / c.sent) : ""
  const replies = c.replied
  const facts = [
    n > 0 ? plural(n, { one: "# person", other: "# people" }) : "",
    sent && b.click_tracking ? t`${clicked} clicked` : "",
    sent ? plural(replies, { one: "# reply", other: "# replies" }) : "",
  ].filter(Boolean)
  return (
    <ListRow
      to={broadcastLink(b.id)}
      onClick={onOpen}
      rowId={b.id}
      cursor={cursor}
      check={check}
      testId="broadcasts-table-row"
      icon={<StateDot state={b.state} />}
      title={
        <span dir="auto" title={inbox?.name} data-testid="broadcast-open">
          {b.name}
        </span>
      }
      secondary={names.join(" + ") || b.subject || t`No subject yet`}
      labels={isActive(b) && <BroadcastProgress b={b} className="w-24" />}
      meta={
        facts.length > 0 && (
          <span className="tabular-nums" title={t`Yuva counts clicks and replies. It does not track opens.`}>
            {facts.join(" · ")}
          </span>
        )
      }
      date={
        at && (
          <time dateTime={at} title={formatRelative(at, i18n.locale)}>
            {formatShort(at, i18n.locale)}
          </time>
        )
      }
    />
  )
}

function SendingNow({ b }: { b: Broadcast }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const num = useNumber()
  const text = useEnumText()
  const action = useBroadcastAction(b.id)
  const { done, total } = progressOf(b)
  const sent = num(done)
  const all = num(total)
  const paused = b.state === "paused"
  return (
    <Card className="gap-3 px-4 py-3.5 shadow-none" data-testid="broadcasts-sending">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <StateBadge state={b.state} />
        <Link
          to={broadcastLink(b.id)}
          className="min-w-0 truncate text-section font-semibold outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {b.name}
        </Link>
        <span className="flex-1" />
        {canManage && b.state !== "preparing" && (
          <Button
            variant="line"
            size="bar"
            disabled={action.isPending}
            onClick={() => action.mutate(paused ? "resume" : "pause")}
            title={keyHint(paused ? t`Resume` : t`Pause`, BROADCAST_KEYS.pause)}
            data-testid={paused ? "broadcasts-sending-resume" : "broadcasts-sending-pause"}
          >
            {paused ? <Trans>Resume</Trans> : <Trans>Pause</Trans>}
          </Button>
        )}
      </div>
      <div className="flex items-center gap-3">
        <BroadcastProgress b={b} className="flex-1" />
        <span className="shrink-0 text-small text-muted-foreground tabular-nums">
          {b.state === "preparing" ? (
            text.broadcastState.preparing
          ) : (
            <Trans>
              {sent} of {all} done
            </Trans>
          )}
        </span>
      </div>
      <ErrorLine error={action.error} />
    </Card>
  )
}

export function BroadcastsOverview() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { canManage } = useSession()
  const status = useBroadcastsStatus()
  const text = useEnumText()
  const names = useViewNames()
  const counts = useBroadcastCounts()
  const inboxId = useProductInbox()
  const { params, set } = useAddress()
  const view = viewOfParams(params)
  const q = params.get("q") ?? ""
  const state = (params.get("state") ?? "") as BroadcastState | ""
  const broadcasts = useBroadcasts(inboxId, undefined, "once")
  const lists = useLists(inboxId, false)
  const archived = useLists(inboxId, true)
  const [creating, setCreating] = useState(false)
  const [closed, toggleGroup] = useClosedGroups()
  const items = useMemo(() => broadcasts.data?.pages.flatMap((p) => p.items) ?? [], [broadcasts.data])
  const byId = new Map(
    [...(lists.data?.pages ?? []), ...(archived.data?.pages ?? [])].flatMap((p) => p.items).map((l) => [l.id, l])
  )
  const inViewItems = items.filter((b) => inView(view, b))
  const states = STATES.filter((s) => inViewItems.some((b) => b.state === s))
  const needle = q.trim().toLowerCase()
  const matching = inViewItems.filter(
    (b) =>
      (!state || b.state === state) &&
      (!needle || b.name.toLowerCase().includes(needle) || b.subject.toLowerCase().includes(needle))
  )
  const groups = STATES.map((s) => ({ key: s, rows: matching.filter((b) => b.state === s) })).filter(
    (g) => g.rows.length > 0
  )
  const grouped = groups.length > 1
  const rows = groups.flatMap((g) => (grouped && closed.has(g.key) ? [] : g.rows))
  const selection = useSelection(
    rows.filter(deletable).map((b) => b.id),
    `${view}|${inboxId}|${q}|${state}`
  )
  const selecting = selection.selecting || selection.count > 0
  const sending = view === "all" || view === "sent" ? items.find(isActive) : undefined
  const listRef = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const open = (id: string) => {
    rememberList(view, listRef.current?.scrollTop ?? 0)
    navigate(broadcastLink(id))
  }
  const { cursorId, setCursorId, moveCursor, openCursor } = useListCursor(
    rows,
    null,
    open,
    !creating,
    listRef,
    true,
    true
  )
  const [scope, setScope] = useState(`${view}|${inboxId}|${q}|${state}`)
  if (scope !== `${view}|${inboxId}|${q}|${state}`) {
    setScope(`${view}|${inboxId}|${q}|${state}`)
    setCursorId(null)
  }
  useLayoutEffect(() => {
    const back = rememberedList()
    if (back.y && listRef.current) listRef.current.scrollTop = back.y
    rememberList(back.view, 0)
  }, [])
  const mayCreate = canManage && status?.mode !== "off"
  useHotkeys(
    {
      ...(mayCreate ? { [BROADCAST_KEYS.create]: () => setCreating(true) } : {}),
      [SHORTCUTS.search]: () => search.current?.focus(),
      ...(canManage
        ? {
            [SHORTCUTS.select]: () => {
              const b = rows.find((x) => x.id === cursorId)
              if (b && deletable(b)) selection.toggle(b.id)
            },
          }
        : {}),
      ...Object.fromEntries(
        VIEWS.map((v, i) => [
          String(i + 1),
          () => navigate(withParam(params, "/broadcasts", "tab", v === "all" ? "" : v)),
        ])
      ),
    },
    !creating
  )
  const anyFilter = !!(q || state)
  const clearFilters = () => set({ q: "", state: "" })
  const check = (b: Broadcast): RowCheck | undefined =>
    canManage
      ? {
          checked: selection.has(b.id),
          selecting,
          name: b.name,
          hidden: !deletable(b),
          onToggle: (range) => selection.toggle(b.id, range),
        }
      : undefined
  const active: ActiveFilter[] = state
    ? [{ key: "state", label: t`Status`, value: text.broadcastState[state], onRemove: () => set({ state: "" }) }]
    : []
  const tabs = VIEWS.map((v) => ({
    key: v,
    label: names[v],
    to: withParam(params, "/broadcasts", "tab", v === "all" ? "" : v),
    count: counts[v],
    testId: `broadcasts-filter-${v}`,
  }))
  const blank = !!broadcasts.data && items.length === 0
  const create =
    mayCreate && !creating
      ? { label: t`New broadcast`, onClick: () => setCreating(true), testId: "broadcasts-home-new" }
      : undefined
  return (
    <PlaceFrame
      title={t`Broadcasts`}
      primary={blank ? undefined : create}
      states={{ label: t`Broadcasts`, items: tabs, current: view }}
      search={
        <InlineSearch
          value={q}
          onChange={(v) => set({ q: v })}
          inputRef={search}
          placeholder={t`Search name or subject…`}
          label={t`Search broadcasts`}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault()
              moveCursor(e.key === "ArrowDown" ? 1 : -1)
            } else if (e.key === "Enter") {
              e.preventDefault()
              openCursor()
            }
          }}
          testId="broadcasts-search"
        />
      }
      filter={
        <FilterField label={<Trans>Status</Trans>}>
          {(id) => (
            <NativeSelect
              id={id}
              size="sm"
              value={state}
              onChange={(e) => set({ state: e.target.value })}
              className="w-48"
              data-testid="broadcasts-state"
            >
              <NativeSelectOption value="">{t`Any status`}</NativeSelectOption>
              {(state && !states.includes(state) ? [...states, state] : states).map((s) => (
                <NativeSelectOption key={s} value={s}>
                  {text.broadcastState[s]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FilterField>
      }
      chips={active}
      onClearChips={clearFilters}
      scrollRef={listRef}
      footer={canManage && <BroadcastBulkBar items={rows} selection={selection} />}
      testId="broadcasts-home"
      headTestId="broadcasts-head"
    >
      <div className="flex flex-col gap-3 px-4 pt-3 empty:hidden phone:px-3">
        {creating && (
          <NewBroadcastForm
            inboxId={inboxId}
            onClose={() => setCreating(false)}
            onCreated={(b) => {
              setCreating(false)
              navigate(broadcastLink(b.id))
            }}
          />
        )}
        <StatusNotice />
        {sending && <SendingNow b={sending} />}
      </div>
      {inboxId && <SenderLine inboxId={inboxId} />}
      <ul
        className="m-0 flex list-none flex-col p-0"
        aria-label={names[view]}
        aria-busy={broadcasts.isPending}
        data-testid="broadcasts-table"
      >
        {broadcasts.isPending ? (
          <ListSkeleton />
        ) : (
          groups.map((g) => (
            <li key={g.key} className="flex flex-col" data-testid="list-group">
              {grouped && (
                <GroupHeader
                  name={text.broadcastState[g.key]}
                  count={g.rows.length}
                  icon={<StateDot state={g.key} />}
                  open={!closed.has(g.key)}
                  onToggle={() => toggleGroup(g.key)}
                  testId={`group-${g.key}`}
                />
              )}
              {!(grouped && closed.has(g.key)) && (
                <ul className="m-0 flex list-none flex-col p-0">
                  {g.rows.map((b) => (
                    <Row
                      key={b.id}
                      b={b}
                      lists={byId}
                      cursor={b.id === cursorId}
                      check={check(b)}
                      onOpen={() => rememberList(view, listRef.current?.scrollTop ?? 0)}
                    />
                  ))}
                </ul>
              )}
            </li>
          ))
        )}
      </ul>
      {!broadcasts.isPending &&
        (broadcasts.error && items.length === 0 ? (
          <EmptyView
            title={<ErrorLine error={broadcasts.error} />}
            action={
              <Button variant="line" size="bar" onClick={() => void broadcasts.refetch()}>
                <Trans>Try again</Trans>
              </Button>
            }
          />
        ) : items.length === 0 ? (
          <EmptyView
            look="hero"
            icon={<MegaphoneIcon aria-hidden className="size-6.5 text-faint" />}
            testId="broadcasts-home-empty"
            title={<Trans>No broadcasts yet</Trans>}
            primary={create}
          />
        ) : (
          matching.length === 0 && (
            <EmptyView
              testId="broadcasts-tab-empty"
              title={
                needle ? (
                  <Trans>No broadcast matches “{q}”.</Trans>
                ) : view === "sent" ? (
                  <Trans>No broadcasts have gone out yet.</Trans>
                ) : view === "scheduled" ? (
                  <Trans>No broadcast is scheduled.</Trans>
                ) : view === "drafts" ? (
                  <Trans>No drafts.</Trans>
                ) : (
                  <Trans>Nothing here.</Trans>
                )
              }
              action={
                anyFilter && (
                  <Button variant="line" size="bar" onClick={clearFilters} data-testid="broadcasts-clear">
                    <Trans>Clear filters</Trans>
                  </Button>
                )
              }
            />
          )
        ))}
      <ErrorLine error={broadcasts.data ? broadcasts.error : null} className="px-4 py-2" />
      {broadcasts.hasNextPage && (
        <div className="px-4 py-3">
          <Button
            variant="line"
            size="bar"
            onClick={() => void broadcasts.fetchNextPage()}
            disabled={broadcasts.isFetchingNextPage}
          >
            <Trans>Load more</Trans>
          </Button>
        </div>
      )}
    </PlaceFrame>
  )
}
