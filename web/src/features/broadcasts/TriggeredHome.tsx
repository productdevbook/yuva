import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { ZapIcon } from "lucide-react"
import { useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router"

import { ErrorLine } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { GroupHeader } from "@/components/common/GroupHeader"
import { ListRow, type RowCheck } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { SHORTCUTS, TRIGGERED_KEYS } from "@/components/common/shortcuts"
import { useEnumText } from "@/components/common/text"
import { InlineSearch } from "@/components/shell/InlineSearch"
import { PlaceFrame } from "@/components/shell/PlaceFrame"
import { Button } from "@/components/ui/button"
import { useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { broadcastLink } from "@/features/broadcasts/link"
import { BroadcastBulkBar, deletable } from "@/features/broadcasts/BroadcastBulk"
import { StateDot, StatusNotice, useBroadcastsStatus, useNumber } from "@/features/broadcasts/BroadcastParts"
import { useClosedGroups, useViewNames, withParam } from "@/features/broadcasts/BroadcastsFrame"
import { NewBroadcastForm } from "@/features/broadcasts/NewBroadcastForm"
import { sentenceCase, useTriggerSentence } from "@/features/broadcasts/Trigger"
import { useListCursor } from "@/features/inbox/listCursor"
import { useAddress } from "@/hooks/use-address"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useSelection } from "@/hooks/use-selection"
import type { Broadcast, BroadcastState } from "@/lib/api"
import { useProductInbox } from "@/lib/products"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

const FILTERS = ["active", "paused", "drafts", "stopped"] as const
type Filter = (typeof FILTERS)[number]

const STATES: BroadcastState[] = ["active", "scheduled", "paused", "draft", "cancelled", "failed"]

function matches(f: Filter | "", b: Broadcast) {
  if (f === "active") return b.state === "active" || b.state === "scheduled"
  if (f === "paused") return b.state === "paused"
  if (f === "drafts") return b.state === "draft"
  if (f === "stopped") return b.state === "cancelled" || b.state === "failed"
  return true
}

function Row({ b, cursor, check }: { b: Broadcast; cursor: boolean; check?: RowCheck }) {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const inbox = (useInboxes().data ?? []).find((i) => i.id === b.inbox_id)
  const sentence = sentenceCase(useTriggerSentence(b), i18n.locale)
  const sent = num(b.counts.sent)
  const waiting = num(b.counts.waiting ?? 0)
  const replies = b.counts.replied
  const facts = [
    b.counts.sent > 0 ? t`${sent} sent` : "",
    b.counts.sent > 0 ? plural(replies, { one: "# reply", other: "# replies" }) : "",
    (b.counts.waiting ?? 0) > 0 ? t`${waiting} waiting` : "",
  ].filter(Boolean)
  return (
    <ListRow
      to={broadcastLink(b.id)}
      rowId={b.id}
      cursor={cursor}
      check={check}
      testId="triggered-row"
      icon={<StateDot state={b.state} kind={b.kind} />}
      title={
        <span dir="auto" title={inbox?.name}>
          {b.name}
        </span>
      }
      secondary={sentence}
      meta={facts.length > 0 && <span className="tabular-nums">{facts.join(" · ")}</span>}
    />
  )
}

export function TriggeredHome() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { canManage } = useSession()
  const status = useBroadcastsStatus()
  const text = useEnumText()
  const views = useViewNames()
  const inboxId = useProductInbox()
  const { params, set } = useAddress()
  const broadcasts = useBroadcasts(inboxId, undefined, "triggered")
  const [creating, setCreating] = useState(false)
  const [closed, toggleGroup] = useClosedGroups()
  const q = params.get("q") ?? ""
  const raw = params.get("tab") as Filter | null
  const filter: Filter | "" = raw && FILTERS.includes(raw) ? raw : ""
  const items = useMemo(() => broadcasts.data?.pages.flatMap((p) => p.items) ?? [], [broadcasts.data])
  const needle = q.trim().toLowerCase()
  const matching = items.filter((b) => matches(filter, b) && (!needle || b.name.toLowerCase().includes(needle)))
  const groups = STATES.map((s) => ({ key: s, rows: matching.filter((b) => b.state === s) })).filter(
    (g) => g.rows.length > 0
  )
  const grouped = groups.length > 1
  const rows = groups.flatMap((g) => (grouped && closed.has(g.key) ? [] : g.rows))
  const selection = useSelection(
    rows.filter(deletable).map((b) => b.id),
    `${filter}|${inboxId}|${q}`
  )
  const selecting = selection.selecting || selection.count > 0
  const names: Record<Filter, string> = {
    active: t`Active`,
    paused: t`Paused`,
    drafts: t`Drafts`,
    stopped: t`Stopped`,
  }
  const listRef = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const open = (id: string) => navigate(broadcastLink(id))
  const { cursorId, setCursorId, moveCursor, openCursor } = useListCursor(
    rows,
    null,
    open,
    !creating,
    listRef,
    true,
    true
  )
  const [scope, setScope] = useState(`${filter}|${inboxId}|${q}`)
  if (scope !== `${filter}|${inboxId}|${q}`) {
    setScope(`${filter}|${inboxId}|${q}`)
    setCursorId(null)
  }
  const mayCreate = canManage && status?.mode !== "off"
  useHotkeys(
    {
      ...(mayCreate ? { [TRIGGERED_KEYS.create]: () => setCreating(true) } : {}),
      [SHORTCUTS.search]: () => search.current?.focus(),
      ...(canManage
        ? {
            [SHORTCUTS.select]: () => {
              const b = rows.find((x) => x.id === cursorId)
              if (b && deletable(b)) selection.toggle(b.id)
            },
          }
        : {}),
    },
    !creating
  )
  const anyFilter = !!(q || filter)
  const clearFilters = () => set({ q: "", tab: "" })
  const loaded = !!broadcasts.data && !broadcasts.hasNextPage
  const tabs = [
    {
      key: "",
      label: t`All`,
      to: withParam(params, "/broadcasts/triggered", "tab", ""),
      count: loaded ? items.length : undefined,
      testId: "triggered-filter-all",
    },
    ...FILTERS.map((f) => ({
      key: f,
      label: names[f],
      to: withParam(params, "/broadcasts/triggered", "tab", f),
      count: loaded ? items.filter((b) => matches(f, b)).length : undefined,
      testId: `triggered-filter-${f}`,
    })),
  ]
  const blank = !!broadcasts.data && items.length === 0
  const create =
    mayCreate && !creating
      ? { label: t`New triggered e-mail`, onClick: () => setCreating(true), testId: "triggered-new" }
      : undefined
  return (
    <PlaceFrame
      title={t`Triggered e-mails`}
      primary={blank ? undefined : create}
      states={{ label: views.triggered, items: tabs, current: filter }}
      search={
        <InlineSearch
          value={q}
          onChange={(v) => set({ q: v })}
          inputRef={search}
          placeholder={t`Search by name…`}
          label={t`Search triggered e-mails`}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault()
              moveCursor(e.key === "ArrowDown" ? 1 : -1)
            } else if (e.key === "Enter") {
              e.preventDefault()
              openCursor()
            }
          }}
          testId="triggered-search"
        />
      }
      scrollRef={listRef}
      footer={canManage && <BroadcastBulkBar items={rows} selection={selection} />}
      testId="triggered-home"
      headTestId="triggered-head"
    >
      <div className="flex flex-col gap-3 px-4 pt-3 empty:hidden phone:px-3">
        {creating && (
          <NewBroadcastForm
            inboxId={inboxId}
            triggered
            onClose={() => setCreating(false)}
            onCreated={(b) => {
              setCreating(false)
              navigate(broadcastLink(b.id))
            }}
          />
        )}
        <StatusNotice />
      </div>
      <ul
        className="m-0 flex list-none flex-col p-0"
        aria-label={views.triggered}
        aria-busy={broadcasts.isPending}
        data-testid="triggered-table"
      >
        {broadcasts.isPending ? (
          <ListSkeleton />
        ) : (
          groups.map((g) => (
            <li key={g.key} className="flex flex-col" data-testid="list-group">
              {grouped && (
                <GroupHeader
                  name={g.key === "cancelled" ? t`Stopped` : text.broadcastState[g.key]}
                  count={g.rows.length}
                  icon={<StateDot state={g.key} kind="triggered" />}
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
                      cursor={b.id === cursorId}
                      check={
                        canManage
                          ? {
                              checked: selection.has(b.id),
                              selecting,
                              name: b.name,
                              hidden: !deletable(b),
                              onToggle: (range) => selection.toggle(b.id, range),
                            }
                          : undefined
                      }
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
            icon={<ZapIcon aria-hidden className="size-6.5 text-faint" />}
            testId="triggered-empty"
            title={<Trans>No triggered e-mails yet</Trans>}
            primary={create}
          />
        ) : (
          matching.length === 0 && (
            <EmptyView
              testId="triggered-tab-empty"
              title={<Trans>Nothing here.</Trans>}
              action={
                anyFilter && (
                  <Button variant="line" size="bar" onClick={clearFilters} data-testid="triggered-clear">
                    <Trans>Clear filters</Trans>
                  </Button>
                )
              }
            />
          )
        ))}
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
