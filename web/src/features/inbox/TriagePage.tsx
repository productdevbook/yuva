import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { useQueryClient } from "@tanstack/react-query"
import { CheckIcon, CircleCheckIcon, CircleDotIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useLocation, useNavigate } from "react-router"

import { inboxRoot } from "@/app/shell"
import { colorFor, ContactAvatar, InitialsAvatar } from "@/components/common/Avatar"
import { BulkBar, PaneBar } from "@/components/common/BulkBar"
import { EmptyView } from "@/components/common/EmptyView"
import { ErrorLine } from "@/components/common/ErrorLine"
import { GroupHeader } from "@/components/common/GroupHeader"
import { Kbd } from "@/components/common/Kbd"
import { ListDetail } from "@/components/common/ListDetail"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { TRIAGE_KEYS, usePageShortcuts } from "@/components/common/ShortcutSheet"
import { useContactName, useSourceText, sourceOf } from "@/components/common/Source"
import { formatDuration, useErrorText, usePreviewText } from "@/components/common/text"
import { toast } from "@/components/common/Toast"
import { ToneChip } from "@/components/common/ToneChip"
import { FilterButton, InlineFilterChip } from "@/components/shell/FilterChips"
import { PageHeader } from "@/components/shell/PageHeader"
import { ProductSquare } from "@/components/shell/ProductCrumb"
import { Button } from "@/components/ui/button"
import { ChatView } from "@/features/conversation/ChatView"
import { useSnoozeTimes } from "@/features/conversation/HeaderActions"
import { useConversation } from "@/features/conversation/queries"
import { rememberChip, rememberInbox } from "@/features/inbox/ChatList"
import { useListFilters } from "@/features/inbox/ListFilters"
import { useBulkTeam, useBulkUpdateConversations, useConversations, useCounts } from "@/features/inbox/queries"
import { setRailView } from "@/features/inbox/railView"
import {
  forget,
  markHandled,
  settleHandled,
  slaView,
  toneOf,
  triageOrder,
  useTriageState,
  waitingSince,
  type Handled,
} from "@/features/inbox/triage"
import { TriagePreview, useHandledText, type Menu, type PersonPick } from "@/features/inbox/TriagePreview"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useIsPhone } from "@/hooks/use-media-query"
import { useSelection } from "@/hooks/use-selection"
import type { ConversationBulkUpdate, ConversationListItem, Member, Team } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useMinute } from "@/lib/sla"
import { useSession } from "@/lib/session"
import {
  isSupport,
  useAssignableMembers,
  useChannelMap,
  useInboxes,
  useLabels,
  useMemberMap,
  useSlaPolicies,
  useTeams,
} from "@/lib/workspace"

type Target = { kind: "member"; member: Member } | { kind: "team"; team: Team }

type Group = {
  rows: ConversationListItem[]
  apply: (ids: string[]) => Promise<string[]>
  revert: (rows: ConversationListItem[]) => Promise<void>
  meta: Pick<Handled, "kind" | "who" | "team" | "when">
}

function memberName(m: Member) {
  return m.name || m.email
}

function useLoad() {
  return new Map((useCounts().data?.assignees ?? []).map((a) => [a.id, a.count]))
}

function useSuggest(inboxId: string | undefined) {
  const all = useAssignableMembers(inboxId)
  const load = useLoad()
  const pool = all.filter((m) => m.online && m.availability !== "away")
  const best = [...pool].sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0))[0]
  return { best, all, load }
}

function useRun() {
  const { t } = useLingui()
  const errorText = useErrorText()
  const handledText = useHandledText()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const [busy, setBusy] = useState(false)
  const run = async (groups: Group[], after: () => void) => {
    setBusy(true)
    const items: [string, Handled][] = []
    try {
      for (const g of groups) {
        if (g.rows.length === 0) continue
        const done = new Set(await g.apply(g.rows.map((c) => c.id)))
        for (const c of g.rows) {
          if (!done.has(c.id)) continue
          items.push([c.id, { ...g.meta, row: c, undo: () => g.revert([c]) }])
        }
        if (done.size < g.rows.length) toast(t`Some conversations could not be changed.`)
      }
    } catch (e) {
      toast(errorText(e))
    }
    setBusy(false)
    if (items.length === 0) return
    const labels = new Set(items.map(([, h]) => handledText.chip(h)))
    const n = items.length
    const outcome = handledText.chip(items[0][1])
    const text = labels.size === 1 ? t`${n} conversations · ${outcome}` : t`${n} conversations distributed`
    markHandled(items, n > 1 ? { ids: items.map(([id]) => id), text } : null)
    after()
  }
  const undo = async (handled: Handled[]) => {
    if (handled.length === 0) return
    setBusy(true)
    try {
      for (const h of handled) await h.undo()
    } catch (e) {
      toast(errorText(e))
    }
    forget(handled.map((h) => h.row.id))
    setBusy(false)
    void qc.invalidateQueries({ queryKey: keys.conversationLists(ws) })
    void qc.invalidateQueries({ queryKey: keys.counts(ws) })
  }
  return { run, undo, busy }
}

function SpamBanner() {
  const { apart } = useSession()
  const counts = useCounts().data
  const spam = useConversations(
    { status: ["open"], spam: true, kind: ["conversation"], purpose: "support" },
    !!counts?.spam
  )
  const first = spam.data?.pages[0]?.items[0]
  if (!counts?.spam || !first) return null
  const who = first.contact.name || first.contact.email || ""
  return (
    <Link
      to={`${inboxRoot(apart)}?box=spam`}
      onClick={() => setRailView("conversations")}
      className="flex shrink-0 items-center gap-2 border-b border-hairline bg-ok-wash px-4 py-1.75 text-small text-fg2 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      data-testid="triage-spam-banner"
    >
      <span className="min-w-0 grow truncate">
        <Trans>A customer may be waiting in Spam: {who}</Trans>
      </span>
      <span className="shrink-0 font-medium text-ok">
        <Trans>Look →</Trans>
      </span>
    </Link>
  )
}

export function TriagePage({ id }: { id: string | null }) {
  const { t, i18n } = useLingui()
  const navigate = useNavigate()
  const { search } = useLocation()
  const phone = useIsPhone()
  const { apart, membership } = useSession()
  const me = membership.member_id
  const root = inboxRoot(apart)
  usePageShortcuts("triage")
  const f = useListFilters("unassigned", "oldest")
  const list = useConversations(f.filters)
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])
  const policies = useSlaPolicies().data
  const now = useMinute()
  const st = useTriageState()
  const counts = useCounts().data
  const products = (useInboxes().data ?? []).filter(isSupport)
  const inboxes = useInboxes().data ?? []
  const product = products.find((p) => p.id === f.chipInbox)
  const productName = product?.name ?? ""
  const filterName = product?.name ?? t`All products`
  const channels = useChannelMap()
  const contactName = useContactName()
  const sourceText = useSourceText()
  const previewText = usePreviewText()
  const handledText = useHandledText()
  const times = useSnoozeTimes()
  const memberMap = useMemberMap()
  const teams = useTeams().data ?? []
  const labels = useLabels().data ?? []
  const bulk = useBulkUpdateConversations()
  const bulkTeam = useBulkTeam()
  const { run, undo, busy } = useRun()
  const [menu, setMenu] = useState<Menu>(null)
  const [details, setDetails] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const [doneOpen, setDoneOpen] = useState(false)

  const inScope = useCallback((c: ConversationListItem) => !f.inboxId || c.inbox_id === f.inboxId, [f.inboxId])
  const ordered = useMemo(() => {
    const loaded = list.data?.pages.flatMap((p) => p.items) ?? []
    const seen = new Set(loaded.map((c) => c.id))
    const extra = [...st.handled.values()].map((h) => h.row).filter((c) => !seen.has(c.id) && inScope(c))
    return [...loaded.filter((c) => !st.done.has(c.id)), ...extra.filter((c) => !st.done.has(c.id))].sort(
      triageOrder(policies, now)
    )
  }, [list.data, st.handled, st.done, inScope, policies, now])
  const openRows = ordered.filter((c) => !st.handled.has(c.id))
  const doneRows = [...st.done.values()].filter((h) => inScope(h.row))
  const sel = useSelection(
    openRows.map((c) => c.id),
    f.scope
  )
  const chosen = openRows.filter((c) => sel.has(c.id))
  const at = id ? ordered.findIndex((c) => c.id === id) : -1
  const row = at >= 0 ? ordered[at] : undefined
  const handled = id ? (st.handled.get(id) ?? st.done.get(id)) : undefined
  const currentOpen = row && !st.handled.has(row.id) ? row : undefined
  const targets = chosen.length > 0 ? chosen : currentOpen ? [currentOpen] : []
  const linkTo = (next: string) => `/conversations/${next}${search}`
  const open = (next: string | undefined) => navigate(next ? linkTo(next) : `${root}${search}`, { replace: true })
  const productWaiting = (p?: string) =>
    p ? (counts?.unassigned_inboxes.find((x) => x.id === p)?.count ?? 0) : (counts?.unassigned ?? 0)

  useEffect(() => {
    if (!id && !phone && openRows[0] && !list.isPending) open(openRows[0].id)
  })

  const goNext = () => {
    const ids = ordered.map((c) => c.id)
    const i = id ? ids.indexOf(id) : -1
    settleHandled()
    const rest = ordered.filter((c) => !st.handled.has(c.id))
    const after = [...rest.filter((c) => ids.indexOf(c.id) > i), ...rest.filter((c) => ids.indexOf(c.id) <= i)]
    setMenu(null)
    open(after.find((c) => c.id !== id)?.id ?? (rest.some((c) => c.id === id) ? (id ?? undefined) : undefined))
  }
  const goPrevious = () => {
    if (openRows.length === 0) return
    const i = id ? openRows.findIndex((c) => c.id === id) : 0
    open(openRows[(i - 1 + openRows.length) % openRows.length].id)
  }

  const suggest = useSuggest(currentOpen?.inbox_id ?? row?.inbox_id)
  const chosenInbox = new Set(chosen.map((c) => c.inbox_id)).size === 1 ? chosen[0]?.inbox_id : undefined
  const bulkPool = useAssignableMembers(chosenInbox)
  const load = suggest.load

  const toMember = (member: Member): Omit<Group, "rows"> => ({
    apply: async (ids) =>
      (await bulk.mutateAsync({ conversation_ids: ids, assignee_id: member.id })).updated.map((c) => c.id),
    revert: async (rows) => {
      await bulk.mutateAsync({ conversation_ids: rows.map((c) => c.id), assignee_id: null })
    },
    meta: member.id === me ? { kind: "mine" } : { kind: "assign", who: memberName(member) },
  })
  const toTeam = (team: Team): Omit<Group, "rows"> => ({
    apply: async (ids) => {
      await bulkTeam.mutateAsync({ ids, teamId: team.id })
      return ids
    },
    revert: async (rows) => {
      for (const c of rows) await bulkTeam.mutateAsync({ ids: [c.id], teamId: c.team_id ?? null })
    },
    meta: { kind: "assign", who: team.name, team: true },
  })
  const change = (
    body: Omit<ConversationBulkUpdate, "conversation_ids">,
    back: Omit<ConversationBulkUpdate, "conversation_ids">,
    meta: Group["meta"]
  ): Omit<Group, "rows"> => ({
    apply: async (ids) => (await bulk.mutateAsync({ conversation_ids: ids, ...body })).updated.map((c) => c.id),
    revert: async (rows) => {
      await bulk.mutateAsync({ conversation_ids: rows.map((c) => c.id), ...back })
    },
    meta,
  })
  const after = () => {
    setMenu(null)
    sel.stop()
  }
  const act = (g: Omit<Group, "rows">, rows = targets) => {
    if (rows.length === 0 || busy) return
    void run([{ ...g, rows }], after)
  }
  const meMember = memberMap.get(me)
  const take = () => meMember && act(toMember(meMember))
  const assignTo = (target: Target, rows = targets) =>
    act(target.kind === "member" ? toMember(target.member) : toTeam(target.team), rows)
  const closeIt = () => act(change({ status: "closed" }, { status: "open" }, { kind: "close" }))
  const spamIt = () => act(change({ spam: true }, { spam: false }, { kind: "spam" }))
  const snoozeIt = (at: Date, when: string, rows = targets) =>
    act(
      change({ status: "snoozed", snooze_until: at.toISOString() }, { status: "open" }, { kind: "snooze", when }),
      rows
    )
  const suggested = suggest.best && currentOpen ? suggest.best : undefined
  const name = suggested ? memberName(suggested) : ""
  const count = suggested ? (load.get(suggested.id) ?? 0) : 0
  const apply = () => {
    if (chosen.length > 1) {
      const pool = bulkPool.filter((m) => m.online && m.availability !== "away")
      if (pool.length === 0) return take()
      const running = new Map(pool.map((m) => [m.id, load.get(m.id) ?? 0]))
      const plan = new Map<string, ConversationListItem[]>()
      for (const c of chosen) {
        const [pick] = [...running.entries()].sort((a, b) => a[1] - b[1])[0]
        running.set(pick, (running.get(pick) ?? 0) + 1)
        plan.set(pick, [...(plan.get(pick) ?? []), c])
      }
      void run(
        [...plan].map(([mid, rows]) => ({ ...toMember(pool.find((m) => m.id === mid)!), rows })),
        after
      )
      return
    }
    if (suggested) assignTo({ kind: "member", member: suggested })
    else take()
  }
  const undoLast = () => {
    if (st.batch) return void undo(st.batch.ids.map((x) => st.handled.get(x)).filter((h): h is Handled => !!h))
    const own = id ? (st.handled.get(id) ?? st.done.get(id)) : undefined
    if (own) return void undo([own])
    if (st.last.length > 0) {
      const back = st.last.map((x) => st.done.get(x)).filter((h): h is Handled => !!h)
      void undo(back).then(() => back[0] && open(back[0].row.id))
    }
  }

  const people = (rows: ConversationListItem[], pool: Member[], best?: Member): PersonPick[] => {
    const inbox = new Set(rows.map((c) => c.inbox_id)).size === 1 ? rows[0]?.inbox_id : undefined
    const mine = pool.find((m) => m.id === me)
    const others = pool.filter((m) => m.id !== me)
    const note = (m: Member) => {
      const count = load.get(m.id) ?? 0
      return plural(count, { one: "# open conversation", other: "# open conversations" })
    }
    const youName = (m: Member) => {
      const name = memberName(m)
      return t`${name} (you)`
    }
    return [
      ...(mine
        ? [
            {
              key: mine.id,
              name: youName(mine),
              note: note(mine),
              tint: colorFor(mine.id),
              suggested: best?.id === mine.id,
              run: () => assignTo({ kind: "member", member: mine }, rows),
            },
          ]
        : []),
      ...others.map((m) => ({
        key: m.id,
        name: memberName(m),
        note: note(m),
        tint: colorFor(m.id),
        suggested: best?.id === m.id,
        run: () => assignTo({ kind: "member", member: m }, rows),
      })),
      ...teams
        .filter((team) => inbox && team.inbox_ids.includes(inbox))
        .map((team) => {
          const size = team.member_ids.length
          return {
            key: team.id,
            name: team.name,
            note:
              team.assignment_mode === "off"
                ? plural(size, { one: "# person", other: "# people" })
                : plural(size, { one: "# person · hands out in turn", other: "# people · hands out in turn" }),
            tint: colorFor(team.id),
            suggested: false,
            run: () => assignTo({ kind: "team", team }, rows),
          }
        }),
    ]
  }
  const snoozePicks = (rows: ConversationListItem[]) =>
    times.map((o) => ({ key: o.label, label: o.label, detail: o.detail, run: () => snoozeIt(o.at, o.label, rows) }))

  useHotkeys({
    [TRIAGE_KEYS.next]: goNext,
    [TRIAGE_KEYS.previous]: goPrevious,
    [TRIAGE_KEYS.apply]: apply,
    [TRIAGE_KEYS.take]: take,
    [TRIAGE_KEYS.assign]: () => targets.length > 0 && setMenu(chosen.length > 0 ? "bulk-assign" : "assign"),
    [TRIAGE_KEYS.snooze]: () =>
      targets.length > 0 &&
      (chosen.length > 0 ? snoozeIt(times[times.length - 1].at, times[times.length - 1].label) : setMenu("snooze")),
    [TRIAGE_KEYS.close]: closeIt,
    [TRIAGE_KEYS.spam]: spamIt,
    [TRIAGE_KEYS.undo]: undoLast,
    [TRIAGE_KEYS.select]: () => currentOpen && sel.toggle(currentOpen.id),
    ...(id && st.handled.has(id) ? { Enter: goNext } : {}),
  })

  const conversation = useConversation(id && !row && !handled ? id : undefined)
  const outside =
    !!id &&
    !row &&
    !handled &&
    !!conversation.data &&
    (!!conversation.data.assignee_id || conversation.data.status !== "open" || conversation.data.spam)

  const title = t({ message: "New conversations", context: "triage page" })
  const waitCount = openRows.length
  const allIds = openRows.map((c) => c.id)
  const otherWaiting = product ? productWaiting() - productWaiting(product.id) : 0

  const rowFor = (c: ConversationListItem) => {
    const h = st.handled.get(c.id)
    const channel = channels.get(c.channel_id ?? "")
    const name = contactName(c, channel, c.contact.name, c.contact.email)
    const sla = slaView(c, policies, now)
    const inbox = inboxes.find((i) => i.id === c.inbox_id)
    const sec = Math.max(60, (now - Date.parse(waitingSince(c))) / 1000)
    const source = sourceOf(c, channel)
    const span = sla ? formatDuration(Math.max(60, sla.minutes * 60), i18n.locale) : ""
    const label = labels.find((l) => c.labels.includes(l.id))
    const chip = h ? (
      <ToneChip tone={toneOf(h.kind)}>{handledText.chip(h)}</ToneChip>
    ) : sla ? (
      <ToneChip tone={sla.breached ? "bad" : "warn"} testId="row-sla">
        {sla.breached ? t`SLA breached · ${span}` : t`SLA ${span}`}
      </ToneChip>
    ) : c.priority === "urgent" || c.priority === "high" ? (
      <ToneChip tone={c.priority === "urgent" ? "bad" : "warn"}>
        {c.priority === "urgent" ? t`Urgent` : t`High`}
      </ToneChip>
    ) : label ? (
      <ToneChip tone="raise" testId="row-label">
        {label.name}
      </ToneChip>
    ) : undefined
    const preview = c.last_message ? previewText(c.last_message) : ""
    return (
      <ListRow
        key={c.id}
        variant="queue"
        to={linkTo(c.id)}
        rowId={c.id}
        current={c.id === id}
        dim={!!h}
        label={source ? `${name}, ${sourceText[source]}` : undefined}
        check={{
          checked: sel.has(c.id),
          selecting: sel.selecting,
          name,
          hidden: !!h,
          onToggle: (range) => sel.toggle(c.id, range),
        }}
        icon={<ContactAvatar name={name} mark={inbox?.branding.color ?? ""} className="size-6.5" />}
        sender={name}
        date={
          <span className={h ? "text-faint" : sla ? (sla.breached ? "text-bad" : "text-warn") : "text-faint"}>
            {formatDuration(sec, i18n.locale)}
          </span>
        }
        title={c.subject.trim() || t`No subject`}
        labels={chip}
        secondary={[inbox?.name, preview].filter(Boolean).join(" · ")}
        testId="list-row"
      />
    )
  }

  const productMenu = (
    <div role="menu" aria-label={t`Product`} className="flex flex-col">
      {[undefined, ...products].map((p) => {
        const on = (p?.id ?? "") === f.chipInbox
        return (
          <button
            key={p?.id ?? "all"}
            type="button"
            role="menuitemradio"
            aria-checked={on}
            onClick={() => {
              rememberInbox(p?.id ?? "")
              setFilterOpen(false)
            }}
            className="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-start text-small text-fg2 outline-none hover:bg-menu-hover focus-visible:bg-menu-hover"
            data-testid={`product-${p?.id ?? "all"}`}
          >
            <ProductSquare color={p ? (p.branding.color ?? "") : undefined} className="size-2 rounded-xs bg-faint" />
            <span className="min-w-0 grow truncate">{p ? p.name : t`All products`}</span>
            <span className="text-caption text-faint tabular-nums">{productWaiting(p?.id)}</span>
            {on && <CheckIcon aria-hidden className="size-3" />}
          </button>
        )
      })}
    </div>
  )

  const mineCount = doneRows.filter((h) => h.kind === "mine").length
  const distributed = doneRows.length
  const emptyView =
    product && waitCount === 0 ? (
      <EmptyView
        className="flex-1"
        icon={<CircleCheckIcon aria-hidden className="size-6.5 text-ok" />}
        title={t`Nothing waiting for ${productName}`}
        text={plural(otherWaiting, {
          one: "# conversation is waiting in other products.",
          other: "# conversations are waiting in other products.",
        })}
        action={
          <Button variant="ink" size="action" onClick={() => rememberInbox("")}>
            <Trans>Show all products</Trans>
          </Button>
        }
        testId="list-empty"
      />
    ) : (
      <EmptyView
        className="flex-1"
        icon={<CircleCheckIcon aria-hidden className="size-6.5 text-ok" />}
        title={t`No new conversations`}
        text={
          doneRows.length > 0
            ? t`Distributed today: ${distributed}. Taken by you: ${mineCount}.`
            : t`New messages show up here.`
        }
        action={
          <>
            {st.last.length > 0 && (
              <Button variant="line" size="bar-tall" onClick={undoLast}>
                <Trans>Undo the last action</Trans>
                <Kbd look="key">Z</Kbd>
              </Button>
            )}
            <Button variant="ink" size="action" render={<Link to={root} onClick={() => rememberChip("mine")} />}>
              <Trans>Go to My conversations</Trans>
            </Button>
          </>
        }
        testId="list-empty"
      />
    )

  const listPane = (
    <section aria-label={title} className="relative flex min-h-0 min-w-0 flex-1 flex-col" data-testid="chat-list">
      <PageHeader
        size="pane"
        title={title}
        filter={
          <>
            {product && (
              <InlineFilterChip
                filter={{
                  key: "product",
                  label: t`Product`,
                  value: product.name,
                  color: product.branding.color ?? "",
                  onRemove: () => rememberInbox(""),
                }}
              />
            )}
            <FilterButton
              look="icon"
              open={filterOpen}
              onOpenChange={setFilterOpen}
              active={product ? 1 : 0}
              ariaLabel={t`Filter: ${filterName}`}
            >
              {productMenu}
            </FilterButton>
          </>
        }
      />
      {product && otherWaiting > 0 && waitCount > 0 && (
        <div
          role="status"
          className="flex shrink-0 items-center gap-2 border-b border-hairline px-4 py-2 text-caption text-muted-foreground"
        >
          <span className="grow">
            {plural(otherWaiting, {
              one: `# more is waiting outside ${productName}.`,
              other: `# more are waiting outside ${productName}.`,
            })}
          </span>
          <Button variant="plain" size="xs" onClick={() => rememberInbox("")}>
            <Trans>Show all</Trans>
          </Button>
        </div>
      )}
      <SelectAllRow selection={sel} total={allIds.length} label={t`Select every waiting conversation`}>
        <span
          title={t`Breached SLAs first, then those about to breach; then live chat and high priority; then the longest waiting.`}
        >
          <Trans>Order: SLA, then priority, then waiting time</Trans>
        </span>
      </SelectAllRow>
      <SpamBanner />
      <div
        role="list"
        aria-label={t`Waiting conversations`}
        className="flex min-h-0 grow flex-col overflow-y-auto pt-1 pb-1"
        data-testid="list"
      >
        <GroupHeader
          variant="plain"
          name={t`Waiting to be distributed`}
          count={waitCount}
          icon={<CircleDotIcon aria-hidden className="size-3.5 text-warn" />}
          testId="group-waiting"
        />
        <ErrorLine error={list.error} className="px-4 py-2" />
        {list.isPending ? (
          <ListSkeleton />
        ) : ordered.length === 0 ? (
          emptyView
        ) : (
          <ul className="m-0 flex list-none flex-col p-0" data-testid="list-box">
            {ordered.map(rowFor)}
          </ul>
        )}
        {doneRows.length > 0 && (
          <>
            <div className="mt-1.5">
              <GroupHeader
                variant="plain"
                name={t`Distributed by you today`}
                count={doneRows.length}
                icon={<CircleCheckIcon aria-hidden className="size-3.5 text-ok" />}
                open={doneOpen}
                onToggle={() => setDoneOpen(!doneOpen)}
                testId="group-done"
              />
            </div>
            {doneOpen && (
              <ul className="m-0 flex list-none flex-col p-0">
                {doneRows.map((h) => {
                  const c = h.row
                  const name = contactName(c, channels.get(c.channel_id ?? ""), c.contact.name, c.contact.email)
                  return (
                    <ListRow
                      key={c.id}
                      variant="trail"
                      to={linkTo(c.id)}
                      current={c.id === id}
                      title={
                        <>
                          {name} · <span className="text-faint">{c.subject.trim() || t`No subject`}</span>
                        </>
                      }
                      labels={<ToneChip tone={toneOf(h.kind)}>{handledText.chip(h)}</ToneChip>}
                      testId="done-row"
                    />
                  )
                })}
              </ul>
            )}
          </>
        )}
      </div>
      <BulkBar
        selection={sel}
        busy={busy}
        placement="dock"
        actions={[
          {
            key: "take",
            label: <Trans>Take it</Trans>,
            disabled: busy,
            onClick: take,
            title: t`Take them (M)`,
            testId: "assign-selected",
          },
          {
            key: "assign",
            label: <Trans>Assign…</Trans>,
            title: t`Assign (A)`,
            open: menu === "bulk-assign",
            onOpenChange: (o) => setMenu(o ? "bulk-assign" : null),
            items: people(chosen, bulkPool, undefined).map((p) => ({
              key: p.key,
              label: (
                <span className="flex min-w-0 items-center gap-2.5">
                  <InitialsAvatar name={p.name} size="menu" tint={p.tint} className={p.tint ? undefined : "bg-info"} />
                  <span className="flex min-w-0 flex-col leading-tight">
                    <span className="truncate">{p.name}</span>
                    <span className="truncate text-caption text-faint">{p.note}</span>
                  </span>
                </span>
              ),
              onClick: p.run,
            })),
            testId: "distribute-selected",
          },
          {
            key: "snooze",
            label: <Trans>Snooze</Trans>,
            disabled: busy,
            onClick: () => snoozeIt(times[times.length - 1].at, times[times.length - 1].label),
            title: times[times.length - 1].label,
            testId: "snooze-selected",
          },
          {
            key: "spam",
            label: <Trans>Spam</Trans>,
            bad: true,
            disabled: busy,
            onClick: spamIt,
            title: t`Spam (!)`,
            testId: "spam-selected",
          },
        ]}
      />
      {st.batch && sel.count === 0 && (
        <PaneBar role="status" dock testId="bulk-done">
          <span className="min-w-0 grow">{st.batch.text}</span>
          <Button variant="line" size="bar" onClick={undoLast} disabled={busy}>
            <Trans>Undo</Trans>
            <Kbd look="key">Z</Kbd>
          </Button>
          <Button variant="ink" size="bar" onClick={goNext}>
            <Trans>OK</Trans>
            <Kbd look="on-ink">J</Kbd>
          </Button>
        </PaneBar>
      )}
    </section>
  )

  const position = at < 0 ? t`Distributed` : `${at + 1} / ${ordered.length}`
  const detail = !id ? undefined : outside ? (
    <ChatView key={id} id={id} detail keys panel={false} inlinePanel={false} onPanel={() => {}} />
  ) : (
    <TriagePreview
      phone={phone}
      m={{
        id,
        row: currentOpen,
        handled,
        position,
        total: ordered.length,
        onPrevious: goPrevious,
        onNext: goNext,
        suggestion:
          suggested && suggested.id !== me
            ? {
                name,
                why: plural(count, {
                  one: "Online, with # open conversation.",
                  other: "Online, with # open conversations.",
                }),
              }
            : undefined,
        primary:
          suggested && suggested.id !== me
            ? {
                label: t`Assign: ${name}`,
                title: t`Suggested (E): ${name}`,
                run: apply,
              }
            : {
                label: t`Take it`,
                title: t`Take it (E): it moves to My conversations, where you write the reply`,
                run: apply,
              },
        showTake: !!suggested && suggested.id !== me,
        onTake: take,
        onClose: closeIt,
        onSpam: spamIt,
        onUndo: undoLast,
        people: currentOpen ? people([currentOpen], suggest.all, suggested) : [],
        snooze: snoozePicks(targets),
        menu,
        setMenu,
        details,
        setDetails,
        busy,
      }}
    />
  )

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid="inbox-page">
      <ListDetail
        size="queue"
        open={!!id}
        back={{ label: title, to: `${root}${search}` }}
        testId="chats"
        list={listPane}
        detail={detail}
        listEmpty={!list.isPending && ordered.length === 0}
      />
    </div>
  )
}
