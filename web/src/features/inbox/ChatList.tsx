import { Trans, useLingui } from "@lingui/react/macro"
import {
  BookUserIcon,
  BotIcon,
  CircleCheckIcon,
  CircleDotIcon,
  ClockIcon,
  CommandIcon,
  EllipsisIcon,
  HourglassIcon,
  InboxIcon,
  KeyboardIcon,
  MegaphoneIcon,
  PinIcon,
  ReplyIcon,
  MessagesSquareIcon,
  SettingsIcon,
  ShieldAlertIcon,
  Trash2Icon,
} from "lucide-react"
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import { useNavigate, useSearchParams, type To } from "react-router"

import { BulkBar, type BulkAction } from "@/components/common/BulkBar"
import { EmptyView } from "@/components/common/EmptyView"
import { GroupHeader } from "@/components/common/GroupHeader"
import { ListPager } from "@/components/common/ListPager"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { ContactAvatar } from "@/components/common/Avatar"
import { ToneChip } from "@/components/common/ToneChip"
import { SearchError, isSearchError } from "@/components/common/SearchError"
import { useShell } from "@/app/shell"
import {
  Dot,
  ErrorLine,
  ImportedChip,
  LabelChip,
  MemberAvatar,
  SlaBadge,
  toast,
  useContactName,
} from "@/components/common"
import { keyLabel, mod, SHORTCUTS } from "@/components/common/ShortcutSheet"
import { formatDateTime, formatDuration, formatShort, useErrorText, usePreviewText } from "@/components/common/text"
import type { Display } from "@/components/shell/DisplayMenu"
import { InlineSearch } from "@/components/shell/InlineSearch"
import { ShortcutTip } from "@/components/shell/PageHeader"
import { useNow } from "@/hooks/use-now"
import { useSelection } from "@/hooks/use-selection"
import { useConfirm } from "@/components/common/ConfirmDialog"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { NewConversationDialog } from "@/features/contact/ContactDetails"
import { ContactSearch } from "@/features/contact/ContactSearch"
import { useDraftText } from "@/features/conversation/actions"
import { useSnoozeTimes } from "@/features/conversation/HeaderActions"
import { TrashLine } from "@/features/conversation/Trash"
import { TrashStrip, useTrashTools } from "@/features/conversation/TrashBulk"
import { useLiveIds } from "@/features/conversation/liveness"
import { Ticks } from "@/features/conversation/messages/MessageActions"
import { currentRating, RatingMark } from "@/features/conversation/rating"
import { inSpamOf, inTrashOf, type ListFilters } from "@/features/inbox/ListFilters"
import { useListCursor } from "@/features/inbox/listCursor"
import { LinkIncidentDialog } from "@/features/status/LinkIncidentDialog"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { ImportBanner } from "@/features/migrations/ImportBanner"
import { useListActions } from "@/features/inbox/memberState"
import { setListQuery, useListSearch } from "@/features/inbox/listSearch"
import { BulkFailuresDialog } from "@/features/fields/BulkFailures"
import { useBulkTeam, useBulkUpdateConversations, useConversations, useCounts } from "@/features/inbox/queries"
import { api, unwrap } from "@/lib/api"
import type { Contact, ConversationBulkFailure, ConversationListItem, ConversationStatus } from "@/lib/api"
import { useSetAvailability } from "@/lib/availability"
import { useSession } from "@/lib/session"
import { useTyping } from "@/lib/typing"
import { cn } from "@/lib/utils"
import {
  isSupport,
  useAssignableMembers,
  useChannelMap,
  useInboxes,
  useLabels,
  useMemberMap,
  useMyTeams,
  useTeams,
} from "@/lib/workspace"

export type Chip = "waiting" | "all" | "mine" | "teams" | "unassigned" | "snoozed" | "done" | "spam" | "trash"
const PAGE_CHIPS: Chip[] = ["waiting", "all", "mine", "teams", "unassigned", "snoozed", "done"]

export function useChips(): Chip[] {
  const { canManage } = useSession()
  const inTeam = useMyTeams().length > 0
  const chips = inTeam ? PAGE_CHIPS : PAGE_CHIPS.filter((c) => c !== "teams")
  return canManage ? [...chips, "spam", "trash"] : [...chips, "spam"]
}

export function isWaiting(c: ConversationListItem) {
  return c.status === "open" && c.last_message?.author_type === "contact"
}

let remembered: Chip = "unassigned"
let rememberedInbox = ""
let focused = 0
const placeListeners = new Set<() => void>()

function subscribePlace(l: () => void) {
  placeListeners.add(l)
  return () => {
    placeListeners.delete(l)
  }
}

export function useRememberedChip(): Chip {
  const offered = useChips()
  const [params] = useSearchParams()
  const box = params.get("box")
  const chip = useSyncExternalStore(subscribePlace, () => remembered)
  if ((box === "spam" || box === "trash") && offered.includes(box)) return box
  return offered.includes(chip) ? chip : "waiting"
}

export function useRememberedInbox() {
  return useSyncExternalStore(subscribePlace, () => rememberedInbox)
}

export function rememberChip(c: Chip) {
  remembered = c
  placeListeners.forEach((l) => l())
}

export function rememberInbox(id: string) {
  rememberedInbox = id
  placeListeners.forEach((l) => l())
}

export function useChipLabels(): Record<Chip, string> {
  const { t } = useLingui()
  return {
    waiting: t`Waiting`,
    all: t`All`,
    mine: t`Mine`,
    teams: t`My teams`,
    unassigned: t`Unassigned`,
    snoozed: t`Snoozed`,
    done: t`Closed`,
    spam: t`Spam`,
    trash: t`Trash`,
  }
}

function useEmptyText(): Record<Chip, string> {
  const { t } = useLingui()
  return {
    waiting: t`Nobody is waiting for a reply.`,
    all: t`No conversations yet.`,
    mine: t`Nothing is assigned to you.`,
    teams: t`Nothing is assigned to your teams.`,
    unassigned: t`Every open conversation has someone.`,
    snoozed: t`Nothing is snoozed.`,
    done: t`Nothing is closed yet.`,
    spam: t`No spam here.`,
    trash: t`The Trash is empty.`,
  }
}

function Preview({
  c,
  current,
  receipts,
  subject,
}: {
  c: ConversationListItem
  current: boolean
  receipts: boolean
  subject?: string
}) {
  const { t } = useLingui()
  const previewText = usePreviewText()
  const draft = useDraftText(c.id)
  const typing = useTyping(c.id).some((a) => a.type === "contact")
  if (typing) {
    return (
      <span className="truncate text-brand" data-testid="row-typing">
        <Trans>typing…</Trans>
      </span>
    )
  }
  if (draft && !current) {
    return (
      <span className="truncate" data-testid="row-draft">
        <span className="font-medium text-brand">
          <Trans>Draft:</Trans>
        </span>{" "}
        {draft}
      </span>
    )
  }
  if (subject) return <span className="truncate">{subject}</span>
  const m = c.last_message
  if (!m) return <span className="truncate italic">{c.subject || t`No messages yet`}</span>
  return (
    <span className="flex min-w-0 items-center gap-1">
      {m.author_type === "bot" && <BotIcon className="size-3.5 shrink-0" aria-label={t`Bot`} data-testid="row-bot" />}
      {m.author_type === "member" && !receipts && (
        <ReplyIcon className="size-3.5 shrink-0" aria-label={t`Team reply`} />
      )}
      {(m.author_type === "member" || m.author_type === "bot") && receipts && (
        <Ticks at={m.created_at} readAt={c.last_read_by_contact_at} />
      )}
      <span className={cn("truncate", m.redacted && "italic")}>{previewText(m) || c.subject}</span>
    </span>
  )
}

function AwayBanner() {
  const { me } = useSession()
  const set = useSetAvailability()
  if (me.person.availability !== "away") return null
  return (
    <Alert
      role="status"
      className="mx-3 mb-2.5 flex items-center gap-2.5 rounded-panel border-0 bg-note py-2.5 ps-3 pe-2 text-small text-note-ink"
      data-testid="away-banner"
    >
      <ClockIcon className="size-3.5 shrink-0" />
      <span className="min-w-0 flex-1">
        <Trans>You are away. Live chat shows nobody available and notifications pause.</Trans>
      </span>
      <Button
        variant="outline"
        size="sm"
        className="h-7 shrink-0 rounded-lg bg-card text-foreground"
        onClick={() => set.mutate("auto")}
        disabled={set.isPending}
      >
        <Trans>I'm back</Trans>
      </Button>
    </Alert>
  )
}

function CleanupBanner({ inboxId }: { inboxId: string }) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const counts = useCounts(["conversation"]).data
  const spam = useConversations(
    { status: ["open"], spam: true, kind: ["conversation"], purpose: "support" },
    !!counts?.spam
  )
  const bulk = useBulkUpdateConversations()
  const items = (spam.data?.pages.flatMap((p) => p.items) ?? []).filter((c) => !inboxId || c.inbox_id === inboxId)
  if (!counts?.spam || items.length === 0) return null
  const ids = items.slice(0, 100).map((c) => c.id)
  const closeAll = () =>
    bulk.mutate(
      { conversation_ids: ids, status: "closed" },
      {
        onSuccess: (r) => {
          const done = r.updated.map((c) => c.id)
          toast(t`${done.length} closed`, () =>
            bulk.mutate({ conversation_ids: done, status: "open" }, { onError: (e) => toast(errorText(e)) })
          )
        },
        onError: (e) => toast(errorText(e)),
      }
    )
  return (
    <Alert
      role="status"
      className="mx-3 mb-2.5 flex flex-wrap items-center gap-2 rounded-panel border-dashed border-border bg-card py-2 ps-3 pe-2 text-small"
      data-testid="cleanup-banner"
    >
      <span className="min-w-0 flex-1">
        <b className="font-medium">
          <Trans>Quick cleanup</Trans>
        </b>{" "}
        <span className="text-faint">
          <Trans>{items.length} marked as spam · no reply needed</Trans>
        </span>
      </span>
      <Button
        variant="line"
        size="bar-tall"
        onClick={closeAll}
        disabled={bulk.isPending}
        data-testid="cleanup-close-all"
      >
        <Trans>Close all</Trans>
      </Button>
    </Alert>
  )
}

export function StartConversation({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [contact, setContact] = useState<Contact | null>(null)
  return (
    <>
      <Dialog
        open={open && !contact}
        onOpenChange={(o) => {
          if (!o) onOpenChange(false)
        }}
      >
        <DialogContent data-testid="start-conversation">
          <DialogHeader>
            <DialogTitle>
              <Trans>Who is it for?</Trans>
            </DialogTitle>
          </DialogHeader>
          {open && <ContactSearch exclude="" onPick={setContact} />}
        </DialogContent>
      </Dialog>
      {contact && (
        <NewConversationDialog
          contact={contact}
          open={open}
          onOpenChange={(o) => {
            if (!o) {
              setContact(null)
              onOpenChange(false)
            }
          }}
        />
      )}
    </>
  )
}

export function ListMenu({ className, children }: { className?: string; children?: React.ReactNode }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { canManage } = useSession()
  const { openPalette, openShortcuts } = useShell()
  return (
    <DropdownMenu>
      <ShortcutTip label={t`Menu`}>
        <DropdownMenuTrigger
          render={<Button variant="plain" size="icon-bar" className={className} />}
          aria-label={t`Menu`}
          data-testid="list-menu"
        >
          <EllipsisIcon aria-hidden />
        </DropdownMenuTrigger>
      </ShortcutTip>
      <DropdownMenuContent align="end" className="min-w-56">
        {children && (
          <>
            {children}
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem onClick={() => navigate("/contacts")} data-testid="open-contacts">
          <BookUserIcon />
          <Trans>Contacts</Trans>
          <DropdownMenuShortcut>{keyLabel(SHORTCUTS.contacts).join(" ")}</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate("/settings")}>
          <SettingsIcon />
          <Trans>Settings</Trans>
          <DropdownMenuShortcut>{mod} ,</DropdownMenuShortcut>
        </DropdownMenuItem>
        {canManage && (
          <DropdownMenuItem onClick={() => navigate("/setup/new")}>
            <InboxIcon />
            <Trans>Add an inbox</Trans>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={openPalette}>
          <CommandIcon />
          <Trans>Everything</Trans>
          <DropdownMenuShortcut>{mod} K</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={openShortcuts}>
          <KeyboardIcon />
          <Trans>Keyboard shortcuts</Trans>
          <DropdownMenuShortcut>?</DropdownMenuShortcut>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function statusGroups(prev: ConversationListItem[]) {
  const groups = new Map<string, { status: ConversationStatus; until?: string; ids: string[] }>()
  for (const c of prev) {
    const until =
      c.status === "snoozed" && c.snooze_until && Date.parse(c.snooze_until) > Date.now() ? c.snooze_until : undefined
    const status: ConversationStatus = c.status === "snoozed" && !until ? "open" : c.status
    const key = `${status}|${until ?? ""}`
    const g = groups.get(key) ?? { status, until, ids: [] }
    g.ids.push(c.id)
    groups.set(key, g)
  }
  return groups.values()
}

export const SHOWN_PROPERTIES = ["product", "labels", "sla", "assignee"] as const

type Group = {
  key: string
  name: string
  icon?: React.ReactNode
  color?: string
  rows: ConversationListItem[]
}

type Bucket = "reply" | "open" | "pending" | "snoozed" | "closed"

const BUCKETS: Bucket[] = ["reply", "open", "pending", "snoozed", "closed"]

function bucketOf(c: ConversationListItem): Bucket {
  if (c.status === "open") return isWaiting(c) ? "reply" : "open"
  return c.status === "pending" ? "pending" : c.status === "snoozed" ? "snoozed" : "closed"
}

export function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let at = el?.parentElement ?? null; at; at = at.parentElement) {
    const y = getComputedStyle(at).overflowY
    if (y === "auto" || y === "scroll") return at
  }
  return null
}

function ConversationRow({
  c,
  current,
  cursor,
  live,
  checked,
  selecting,
  shown,
  to,
  onToggle,
}: {
  c: ConversationListItem
  current: boolean
  cursor: boolean
  live: boolean
  checked: boolean
  selecting: boolean
  shown: Set<string>
  to: To
  onToggle: (range: boolean) => void
}) {
  const { t, i18n } = useLingui()
  const channel = useChannelMap().get(c.channel_id ?? "")
  const members = useMemberMap()
  const assignee = c.assignee_id ? members.get(c.assignee_id) : undefined
  const contactName = useContactName()
  const name = contactName(c, channel, c.contact.name, c.contact.email)
  const rating = currentRating(c)
  const labels = useLabels().data ?? []
  const chips = labels.filter((l) => c.labels.includes(l.id))
  const waiting = isWaiting(c)
  const now = useNow(60_000)
  const subject = c.subject.trim()
  const since = c.assign_waiting_since ? formatDateTime(c.assign_waiting_since, i18n.locale) : ""
  const receipts = channel?.kind === "chat" || channel?.kind === "app"
  const preview = <Preview c={c} current={current} receipts={receipts} />
  const urgent = c.priority === "urgent"
  const inbox = (useInboxes().data ?? []).find((i) => i.id === c.inbox_id)
  const showLabels = shown.has("labels") && chips.length > 0
  const trail = (shown.has("sla") && c.sla) || rating || (!assignee && c.assign_waiting_since)
  return (
    <ListRow
      variant="queue"
      to={to}
      rowId={c.id}
      current={current}
      cursor={cursor}
      unread={c.unread}
      check={{ checked, selecting, name, onToggle }}
      testId="list-row"
      icon={<ContactAvatar name={name} mark={inbox?.branding.color ?? ""} className="size-6.5" />}
      sender={
        <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 align-top" data-testid="row-source">
          {c.unread && (
            <span className="size-1.5 shrink-0 rounded-full bg-brand" aria-label={t`Unread`} data-testid="row-unread" />
          )}
          {c.pinned_at && (
            <PinIcon className="size-3 shrink-0 rotate-45 text-faint" aria-label={t`Pinned`} data-testid="row-pinned" />
          )}
          <span className="min-w-0 truncate">{name}</span>
          {live && (
            <span className="size-2 shrink-0 rounded-full bg-success" title={t`Online now`} data-testid="row-live" />
          )}
          {c.imported && <ImportedChip at={c.imported.at} />}
          {c.broadcast_id && (
            <MegaphoneIcon
              className="size-3.5 shrink-0 text-brand"
              aria-label={t`Reply to a broadcast`}
              data-testid="row-broadcast"
            />
          )}
        </span>
      }
      title={subject || t`No subject`}
      secondary={
        c.trashed_at ? (
          <TrashLine c={c} />
        ) : (
          <span className="flex min-w-0 items-center gap-1">
            {shown.has("product") && inbox && <span className="shrink-0">{inbox.name} ·</span>}
            {preview}
          </span>
        )
      }
      labels={
        (urgent || showLabels || trail || (shown.has("assignee") && assignee)) && (
          <>
            {urgent && <ToneChip tone="bad">{t`Urgent`}</ToneChip>}
            {showLabels && chips.slice(0, 2).map((l) => <LabelChip key={l.id} name={l.name} color={l.color} />)}
            {shown.has("sla") && c.sla && <SlaBadge sla={c.sla} className="max-w-32" />}
            {rating && <RatingMark rating={rating.rating} comment={rating.comment} />}
            {!assignee && c.assign_waiting_since && (
              <ClockIcon
                className="size-3.5 shrink-0 text-warning"
                aria-label={t`Waiting for an available teammate since ${since}`}
                data-testid="row-assign-waiting"
              />
            )}
            {shown.has("assignee") && assignee && (
              <span title={t`Assigned to ${assignee.name || assignee.email}`} data-testid="row-assignee">
                <MemberAvatar name={assignee.name || assignee.email} className="size-4.5 text-nano" />
              </span>
            )}
          </>
        )
      }
      date={
        <time
          dateTime={c.last_activity_at}
          title={formatDateTime(c.last_activity_at, i18n.locale)}
          className={cn(waiting && "font-medium text-brand")}
        >
          {waiting
            ? formatDuration(Math.max(60, (now - Date.parse(c.last_activity_at)) / 1000), i18n.locale)
            : formatShort(c.last_activity_at, i18n.locale)}
        </time>
      }
    />
  )
}

function useGroups(
  pinned: ConversationListItem[],
  main: ConversationListItem[],
  grouping: string,
  emptyGroups: boolean
): Group[] {
  const { t } = useLingui()
  const inboxes = (useInboxes().data ?? []).filter(isSupport)
  const icon = "size-3.5 text-muted-foreground"
  const pinnedGroup: Group[] =
    pinned.length > 0 ? [{ key: "pinned", name: t`Pinned`, icon: <PinIcon className={icon} />, rows: pinned }] : []
  if (grouping === "status") {
    const names: Record<Bucket, string> = {
      reply: t`To reply`,
      open: t`Waiting on the customer`,
      pending: t`Pending`,
      snoozed: t`Snoozed`,
      closed: t`Closed`,
    }
    const icons: Record<Bucket, React.ReactNode> = {
      reply: <ReplyIcon className={icon} />,
      open: <CircleDotIcon className={icon} />,
      pending: <HourglassIcon className={icon} />,
      snoozed: <ClockIcon className={icon} />,
      closed: <CircleCheckIcon className={icon} />,
    }
    const groups = BUCKETS.map((b) => ({
      key: b,
      name: names[b],
      icon: icons[b],
      rows: main.filter((c) => bucketOf(c) === b),
    }))
    return [...pinnedGroup, ...groups.filter((g) => emptyGroups || g.rows.length > 0)]
  }
  if (grouping === "product") {
    const known = new Set(inboxes.map((i) => i.id))
    const groups: Group[] = inboxes.map((i) => ({
      key: i.id,
      name: i.name,
      color: i.branding.color ?? "",
      rows: main.filter((c) => c.inbox_id === i.id),
    }))
    const rest = main.filter((c) => !known.has(c.inbox_id))
    if (rest.length > 0) groups.push({ key: "other", name: t`Other`, rows: rest })
    return [...pinnedGroup, ...groups.filter((g) => emptyGroups || g.rows.length > 0)]
  }
  return [...pinnedGroup, { key: "all", name: "", rows: main }]
}

export function ChatList({
  f,
  display,
  currentId,
  onOpen,
  linkTo,
  active = true,
  triage = false,
  pagerSlot,
  searchSlot,
  place,
  onSelecting,
  autoOpen = false,
  onRows,
}: {
  f: ListFilters
  display: Display
  currentId: string | null
  onOpen: (id: string, auto?: boolean) => void
  linkTo: (id: string) => To
  active?: boolean
  triage?: boolean
  pagerSlot?: HTMLElement | null
  searchSlot?: HTMLElement | null
  place?: string
  onSelecting?: (count: number) => void
  autoOpen?: boolean
  onRows?: (count: number | null) => void
}) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const { canManage, membership } = useSession()
  const [confirm, confirmDialog] = useConfirm()
  const { query, focus, select } = useListSearch()
  const search = useRef<HTMLInputElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const sentinel = useRef<HTMLDivElement>(null)
  const [nearEnd, setNearEnd] = useState(false)
  const [linking, setLinking] = useState(false)
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const { chip, view, openOnly, filters, sort } = f

  const list = useConversations(filters)
  const pinnedList = useConversations({ ...filters, pinned: true })
  const loaded = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data])
  const pinnedLoaded = useMemo(() => pinnedList.data?.pages.flatMap((p) => p.items) ?? [], [pinnedList.data])
  const byTime = (a: ConversationListItem, b: ConversationListItem) =>
    (a.last_activity_at < b.last_activity_at ? 1 : -1) * (sort === "oldest" ? -1 : 1)
  const pinnedRows = [...pinnedLoaded, ...loaded.filter((c) => c.pinned_at && !pinnedLoaded.some((x) => x.id === c.id))]
    .filter((c) => c.pinned_at && f.keep(c))
    .sort(sort === "sla_due" ? () => 0 : byTime)
  const mainRows = loaded.filter((c) => !c.pinned_at && f.keep(c))
  if (sort === "oldest") mainRows.sort(byTime)
  const groups = useGroups(pinnedRows, mainRows, display.grouping, display.emptyGroups)
  const all = groups.flatMap((g) => g.rows)
  const rows = groups.flatMap((g) => (closed.has(g.key) ? [] : g.rows))
  const shown = new Set(display.shown)
  const live = useLiveIds(all.filter((c) => c.status !== "closed"))
  const browsing = !currentId
  const { cursorId, setCursorId, moveCursor, openCursor, step } = useListCursor(
    rows,
    currentId,
    onOpen,
    active,
    scroller,
    browsing,
    browsing
  )
  const sel = useSelection(
    rows.map((c) => c.id),
    f.scope
  )
  const selecting = sel.selecting || sel.count > 0

  const [seenScope, setSeenScope] = useState(f.scope)
  if (seenScope !== f.scope) {
    setSeenScope(f.scope)
    setCursorId(null)
  }
  useEffect(() => {
    scrollParent(scroller.current)?.scrollTo({ top: 0 })
  }, [f.scope])

  const first = rows[0]?.id
  useEffect(() => {
    if (autoOpen && active && !currentId && !list.isPending && first) onOpen(first, true)
  }, [autoOpen, active, currentId, list.isPending, first, onOpen])
  const rowCount = list.isPending ? null : all.length
  useEffect(() => {
    onRows?.(rowCount)
  }, [rowCount, onRows])

  const count = sel.count
  useEffect(() => {
    onSelecting?.(count)
  }, [count, onSelecting])
  useEffect(() => () => onSelecting?.(0), [onSelecting])

  const shownIds = useRef({ scope: f.scope, ids: [] as string[] })
  useEffect(() => {
    const before = shownIds.current
    const ids = rows.map((c) => c.id)
    shownIds.current = { scope: f.scope, ids }
    if (!active || !currentId || selecting || list.isPending || before.scope !== f.scope) return
    const at = before.ids.indexOf(currentId)
    if (at < 0 || ids.includes(currentId)) return
    const next = ids[Math.min(at, ids.length - 1)]
    if (next) onOpen(next)
  })

  const [selectSeen, setSelectSeen] = useState(select)
  if (select !== selectSeen) {
    setSelectSeen(select)
    sel.start()
  }

  useEffect(() => {
    if (focus <= focused) return
    focused = focus
    requestAnimationFrame(() => search.current?.focus())
  }, [focus, searchSlot])

  useEffect(() => {
    const el = sentinel.current
    if (!el || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver((entries) => setNearEnd(entries.some((e) => e.isIntersecting)), {
      root: scrollParent(el),
      rootMargin: "400px",
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list
  useEffect(() => {
    if (nearEnd && hasNextPage && !isFetchingNextPage) void fetchNextPage()
  }, [nearEnd, hasNextPage, isFetchingNextPage, fetchNextPage, loaded.length])

  const empty = useEmptyText()

  const chosenRows = rows.filter((c) => sel.has(c.id))
  const chosen = chosenRows.map((c) => c.id)
  const none = chosen.length === 0
  const bulk = useBulkUpdateConversations()
  const memberActions = useListActions()
  const times = useSnoozeTimes()
  const failed = (e: unknown) => toast(errorText(e))
  const restoreStatus = (prev: ConversationListItem[]) => {
    for (const g of statusGroups(prev))
      bulk.mutate({ conversation_ids: g.ids, status: g.status, snooze_until: g.until }, { onError: failed })
  }
  const [failures, setFailures] = useState<ConversationBulkFailure[]>([])
  const changeStatus = (
    prev: ConversationListItem[],
    change: { status: ConversationStatus; snooze_until?: string },
    done: (n: number) => string
  ) => {
    if (prev.length === 0) return
    bulk.mutate(
      { conversation_ids: prev.map((c) => c.id), ...change },
      {
        onSuccess: (r) => {
          const ids = new Set(r.updated.map((c) => c.id))
          if (ids.size > 0) toast(done(ids.size), () => restoreStatus(prev.filter((c) => ids.has(c.id))))
          if (r.failed.length > 0) setFailures(r.failed)
          sel.stop()
        },
        onError: failed,
      }
    )
  }
  const closeChosen = () =>
    changeStatus(
      chosenRows.filter((c) => c.status !== "closed").slice(0, 100),
      { status: "closed" },
      (n) => t`${n} closed`
    )
  const snoozeChosen = (at: Date, when: string) =>
    changeStatus(
      chosenRows.slice(0, 100),
      { status: "snoozed", snooze_until: at.toISOString() },
      (n) => t`${n} snoozed, back ${when}`
    )
  const me = membership.member_id
  const allMine = chosenRows.length > 0 && chosenRows.every((c) => c.assignee_id === me)
  const assignBack = (prev: ConversationListItem[], ids: Set<string>) => () => {
    const back = new Map<string | null, string[]>()
    for (const c of prev.filter((x) => ids.has(x.id))) {
      const key = c.assignee_id ?? null
      back.set(key, [...(back.get(key) ?? []), c.id])
    }
    for (const [assignee, list] of back)
      bulk.mutate({ conversation_ids: list, assignee_id: assignee }, { onError: failed })
  }
  const assignChosen = () => {
    const prev = chosenRows.filter((c) => c.assignee_id !== me).slice(0, 100)
    if (prev.length === 0) return
    bulk.mutate(
      { conversation_ids: prev.map((c) => c.id), assignee_id: me },
      {
        onSuccess: (r) => {
          const ids = new Set(r.updated.map((c) => c.id))
          const n = ids.size
          if (n > 0) toast(t`${n} assigned to you`, assignBack(prev, ids))
          if (r.failed.length > 0) setFailures(r.failed)
          sel.stop()
        },
        onError: failed,
      }
    )
  }
  const oneInbox = new Set(chosenRows.map((c) => c.inbox_id)).size === 1 ? chosenRows[0]?.inbox_id : undefined
  const assignable = useAssignableMembers(oneInbox)
  const load = new Map((useCounts().data?.assignees ?? []).map((a) => [a.id, a.count]))
  const pool = assignable.filter((m) => m.online && m.availability !== "away")
  const distributeChosen = async () => {
    const prev = chosenRows.filter((c) => !c.assignee_id).slice(0, 100)
    if (prev.length === 0 || pool.length === 0) return
    const running = new Map(pool.map((m) => [m.id, load.get(m.id) ?? 0]))
    const plan = new Map<string, string[]>()
    for (const c of prev) {
      const [id] = [...running.entries()].sort((a, b) => a[1] - b[1])[0]
      running.set(id, (running.get(id) ?? 0) + 1)
      plan.set(id, [...(plan.get(id) ?? []), c.id])
    }
    const ids = new Set<string>()
    const fails: ConversationBulkFailure[] = []
    try {
      for (const [assignee, list] of plan) {
        const r = await bulk.mutateAsync({ conversation_ids: list, assignee_id: assignee })
        for (const c of r.updated) ids.add(c.id)
        fails.push(...r.failed)
      }
    } catch (e) {
      failed(e)
    }
    const n = ids.size
    if (n > 0) toast(t`${n} distributed`, assignBack(prev, ids))
    if (fails.length > 0) setFailures(fails)
    sel.stop()
  }
  const anyUnread = chosenRows.some((c) => c.unread)
  const readChosen = () => {
    const ids = chosenRows.filter((c) => c.unread === anyUnread).map((c) => c.id)
    const n = ids.length
    if (n === 0) return
    for (const id of ids) {
      if (anyUnread) memberActions.markRead(id)
      else memberActions.markUnread(id)
    }
    const undo = () => {
      for (const id of ids) {
        if (anyUnread) memberActions.markUnread(id)
        else memberActions.markRead(id)
      }
    }
    toast(anyUnread ? t`${n} marked as read` : t`${n} marked as unread`, undo)
    sel.stop()
  }
  const labelChosen = (labelIdToToggle: string) => {
    const every = chosenRows.every((c) => c.labels.includes(labelIdToToggle))
    const targets = chosenRows.filter((c) => c.labels.includes(labelIdToToggle) === every).map((c) => c.id)
    const body = (add: boolean) => (add ? { add_labels: [labelIdToToggle] } : { remove_labels: [labelIdToToggle] })
    bulk.mutate(
      { conversation_ids: targets.slice(0, 100), ...body(!every) },
      {
        onSuccess: () => {
          toast(t`Labels changed`, () =>
            bulk.mutate({ conversation_ids: targets.slice(0, 100), ...body(every) }, { onError: failed })
          )
          sel.stop()
        },
        onError: failed,
      }
    )
  }
  const allLabels = useLabels().data ?? []
  const allTeams = useTeams().data ?? []
  const bulkTeam = useBulkTeam()
  const teamsForAll = allTeams.filter((team) => chosenRows.every((c) => team.inbox_ids.includes(c.inbox_id)))
  const teamChosen = (id: string | null) =>
    bulkTeam.mutate(
      { ids: chosen.slice(0, 100), teamId: id },
      {
        onSuccess: () => {
          toast(t`Team changed`)
          sel.stop()
        },
        onError: failed,
      }
    )
  const inTrash = inTrashOf(f)
  const inSpam = inSpamOf(f)
  const trashTools = useTrashTools()
  const setTrashed = async (ids: string[], trashed: boolean) => {
    const done: string[] = []
    try {
      for (let at = 0; at < ids.length; at += 100) {
        const r = await bulk.mutateAsync({ conversation_ids: ids.slice(at, at + 100), trashed })
        done.push(...r.updated.map((c) => c.id))
      }
    } catch (e) {
      failed(e)
    }
    return done
  }
  const trashChosen = () => {
    const ids = [...chosen]
    if (ids.length === 0) return
    confirm({
      title: <Trans>Move {ids.length} to the Trash?</Trans>,
      description: (
        <Trans>
          They disappear for your team and for the customers. You can restore them from the Trash for 30 days, then they
          are deleted for good with their messages and files.
        </Trans>
      ),
      confirm: <Trans>Move to the Trash</Trans>,
      run: () =>
        void setTrashed(ids, true).then((done) => {
          if (done.length === 0) return
          toast(t`${done.length} moved to the Trash`, () => void setTrashed(done, false))
          sel.stop()
        }),
    })
  }
  const restoreChosen = () => {
    const ids = [...chosen]
    if (ids.length === 0) return
    void setTrashed(ids, false).then((done) => {
      if (done.length === 0) return
      toast(t`${done.length} restored`, () => void setTrashed(done, true))
      sel.stop()
    })
  }
  const setSpam = (ids: string[], spam: boolean) =>
    bulk.mutate(
      { conversation_ids: ids.slice(0, 100), spam },
      {
        onSuccess: (r) => {
          const done = r.updated.map((c) => c.id)
          if (done.length === 0) return
          toast(spam ? t`${done.length} marked as spam` : t`${done.length} marked as not spam`, () =>
            bulk.mutate({ conversation_ids: done, spam: !spam }, { onError: failed })
          )
          sel.stop()
        },
        onError: failed,
      }
    )
  const notSpamChosen = () => chosen.length > 0 && setSpam([...chosen], false)
  const blockChosen = async () => {
    const ids = [...new Set(chosenRows.map((c) => c.contact_id))]
    if (ids.length === 0) return
    try {
      for (const contactId of ids)
        await unwrap(
          api.PATCH("/v1/contacts/{contactId}", { params: { path: { contactId } }, body: { blocked: true } })
        )
      toast(t`Blocked`)
      sel.stop()
    } catch (e) {
      failed(e)
    }
  }
  const spamChosen = () => chosen.length > 0 && setSpam([...chosen], true)
  const deleteChosen = () =>
    trashTools.deleteForever([...chosen], (id) => chosenRows.find((c) => c.id === id)?.subject || id, sel.stop)
  useHotkeys(
    {
      [SHORTCUTS.select]: () => {
        const id = cursorId ?? currentId
        if (id) sel.toggle(id)
        else sel.start()
      },
      ...(selecting && !none
        ? {
            [SHORTCUTS.linkSelected]: () => setLinking(true),
            ...(!inTrash && !inSpam
              ? {
                  [SHORTCUTS.close]: closeChosen,
                  [SHORTCUTS.unread]: readChosen,
                  [SHORTCUTS.hand]: assignChosen,
                  ...(triage ? { [SHORTCUTS.spam]: spamChosen } : {}),
                }
              : {}),
            ...(canManage && !inSpam
              ? { [inTrash ? SHORTCUTS.restore : SHORTCUTS.trash]: inTrash ? restoreChosen : trashChosen }
              : {}),
            ...(canManage && inSpam ? { [SHORTCUTS.trash]: trashChosen } : {}),
            ...(inSpam ? { [SHORTCUTS.spam]: notSpamChosen } : {}),
            ...(canManage && inTrash ? { [SHORTCUTS.deleteForever]: deleteChosen } : {}),
          }
        : {}),
    },
    active
  )

  const searchBox =
    searchSlot &&
    createPortal(
      <InlineSearch
        value={query}
        onChange={(v) => {
          setListQuery(v)
          setCursorId(null)
        }}
        inputRef={search}
        name="list-search"
        placeholder={t`Search people, subjects, messages`}
        label={t`Search conversations`}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault()
            moveCursor(e.key === "ArrowDown" ? 1 : -1)
          } else if (e.key === "Enter") {
            e.preventDefault()
            openCursor()
          }
        }}
        testId="list-search"
      />,
      searchSlot
    )

  const busy = bulk.isPending || bulkTeam.isPending
  const snoozeItems = times.map((o) => ({
    key: o.label,
    label: o.label,
    detail: o.detail,
    onClick: () => snoozeChosen(o.at, o.when),
  }))
  const bulkActions: BulkAction[] = inTrash
    ? [
        {
          key: "restore",
          label: <Trans>Restore</Trans>,
          disabled: none || busy,
          onClick: restoreChosen,
          title: t`Restore (${SHORTCUTS.restore})`,
          testId: "restore-selected",
        },
        ...(canManage
          ? [
              {
                key: "delete-forever",
                label: <Trans>Delete forever</Trans>,
                bad: true,
                disabled: none || trashTools.pending,
                onClick: deleteChosen,
                title: t`Delete for good (${SHORTCUTS.deleteForever})`,
                testId: "delete-forever-selected",
              },
            ]
          : []),
      ]
    : inSpam
      ? [
          {
            key: "not-spam",
            label: <Trans>Not spam</Trans>,
            disabled: none || busy,
            onClick: notSpamChosen,
            title: t`Not spam (${SHORTCUTS.spam})`,
            testId: "not-spam-selected",
          },
          {
            key: "block",
            label: <Trans>Block contact</Trans>,
            disabled: none || busy,
            onClick: () => void blockChosen(),
            testId: "block-selected",
          },
          ...(canManage
            ? [
                {
                  key: "trash",
                  label: <Trans>Move to the Trash</Trans>,
                  bad: true,
                  disabled: none || busy,
                  onClick: trashChosen,
                  title: t`Move to the Trash (${SHORTCUTS.trash})`,
                  testId: "trash-selected",
                },
              ]
            : []),
        ]
      : [
          ...(triage
            ? [
                {
                  key: "distribute",
                  label: <Trans>Distribute</Trans>,
                  disabled: none || busy || pool.length === 0,
                  onClick: () => void distributeChosen(),
                  title:
                    pool.length === 0 ? t`Nobody who can take them is online` : t`Spread among the online teammates`,
                  testId: "distribute-selected",
                },
              ]
            : []),
          {
            key: "assign",
            label: <Trans>Assign to me</Trans>,
            disabled: none || busy || allMine,
            onClick: assignChosen,
            title: t`Assign to me (${SHORTCUTS.hand})`,
            testId: "assign-selected",
          },
          triage
            ? {
                key: "spam",
                label: <Trans>Spam</Trans>,
                disabled: none || busy,
                onClick: spamChosen,
                title: t`Spam (${SHORTCUTS.spam})`,
                testId: "spam-selected",
              }
            : {
                key: "snooze",
                label: <Trans>Snooze</Trans>,
                disabled: none || busy,
                heading: <Trans>When should they come back?</Trans>,
                items: snoozeItems,
                testId: "snooze-selected",
              },
          {
            key: "close",
            label: <Trans>Close</Trans>,
            disabled: none || busy,
            onClick: closeChosen,
            title: t`Close (${SHORTCUTS.close})`,
            testId: "close-selected",
          },
          {
            key: "label",
            label: <Trans>Label</Trans>,
            disabled: none || busy,
            empty: <Trans>No labels yet. Add them in settings.</Trans>,
            items: allLabels.map((l) => ({
              key: l.id,
              label: (
                <>
                  <Dot color={l.color} />
                  {l.name}
                </>
              ),
              checked: chosenRows.length > 0 && chosenRows.every((c) => c.labels.includes(l.id)),
              onClick: () => labelChosen(l.id),
            })),
            testId: "label-selected",
          },
          {
            key: "read",
            label: anyUnread || none ? <Trans>Mark as read</Trans> : <Trans>Mark as unread</Trans>,
            menu: true,
            onClick: readChosen,
            shortcut: SHORTCUTS.unread,
            testId: "read-selected",
          },
          ...(triage && times.length > 0
            ? [
                {
                  key: "snooze",
                  label: <Trans>Snooze</Trans>,
                  menu: true,
                  items: snoozeItems,
                  testId: "snooze-selected",
                },
              ]
            : []),
          ...(allTeams.length > 0
            ? [
                {
                  key: "team",
                  label: <Trans>Team</Trans>,
                  menu: true,
                  disabled: bulkTeam.isPending,
                  empty: <Trans>No team covers all the selected inboxes.</Trans>,
                  items: [
                    ...teamsForAll.map((team) => ({
                      key: team.id,
                      label: team.name,
                      onClick: () => teamChosen(team.id),
                    })),
                    ...(teamsForAll.length > 0
                      ? [{ key: "none", label: <Trans>Remove the team</Trans>, onClick: () => teamChosen(null) }]
                      : []),
                  ],
                  testId: "team-selected",
                },
              ]
            : []),
          {
            key: "link",
            label: <Trans>Link to an incident</Trans>,
            menu: true,
            onClick: () => setLinking(true),
            shortcut: keyLabel(SHORTCUTS.linkSelected).join(""),
            testId: "link-selected",
          },
          ...(canManage
            ? [
                {
                  key: "trash",
                  label: <Trans>Delete</Trans>,
                  bad: true,
                  menu: true,
                  disabled: bulk.isPending,
                  onClick: trashChosen,
                  shortcut: SHORTCUTS.trash,
                  testId: "trash-selected",
                },
              ]
            : []),
        ]

  const row = (c: ConversationListItem) => (
    <ConversationRow
      key={c.id}
      c={c}
      current={c.id === currentId}
      cursor={c.id === cursorId}
      live={live.has(c.id)}
      checked={sel.has(c.id)}
      selecting={selecting}
      shown={shown}
      to={linkTo(c.id)}
      onToggle={(range) => sel.toggle(c.id, range)}
    />
  )

  const at = currentId ? rows.findIndex((c) => c.id === currentId) : -1
  const pager =
    pagerSlot &&
    currentId &&
    createPortal(
      <ListPager
        variant="compact"
        at={at}
        total={rows.length}
        more={!!hasNextPage}
        place={place ?? t`Conversations`}
        onPrevious={() => step(-1)}
        onNext={() => step(1)}
        previousLabel={t`Previous conversation (${SHORTCUTS.previous})`}
        nextLabel={t`Next conversation (${SHORTCUTS.next})`}
      />,
      pagerSlot
    )

  const toggleGroup = (key: string) =>
    setClosed((cur) => {
      const next = new Set(cur)
      if (!next.delete(key)) next.add(key)
      return next
    })

  return (
    <nav aria-label={t`Conversations`} className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="chat-list">
      {pager}
      {searchBox}
      <SearchError error={list.error} className="mx-3 mt-2" />
      <div className="flex flex-col gap-2 px-3 pt-2 empty:hidden [&>*]:mx-0 [&>*]:mb-0">
        <AwayBanner />
        {!view.id && !openOnly && chip === "waiting" && <CleanupBanner inboxId={f.inboxId} />}
        {inTrash && canManage && <TrashStrip onEmpty={(n) => trashTools.emptyTrash(n)} busy={trashTools.pending} />}
        <ImportBanner />
      </div>
      {trashTools.dialogs}
      <SelectAllRow selection={sel} total={rows.length} label={t`Select all`}>
        <Trans>Select all</Trans>
      </SelectAllRow>
      <div className="flex min-h-0 grow flex-col overflow-y-auto pt-1 pb-1">
        <div ref={scroller} className="flex flex-1 flex-col" data-testid="list">
          <ul className="m-0 flex list-none flex-col p-0" data-testid="list-box" aria-busy={list.isPending}>
            {list.isPending ? (
              <ListSkeleton />
            ) : all.length === 0 && !hasNextPage && !display.emptyGroups ? null : (
              groups.map((g) => (
                <li key={g.key} className="flex flex-col" data-testid="list-group">
                  {(g.name || groups.length > 1) && g.key !== "all" && (
                    <GroupHeader
                      variant="plain"
                      name={g.name}
                      count={g.rows.length}
                      icon={g.icon}
                      color={g.color}
                      open={!closed.has(g.key)}
                      onToggle={() => toggleGroup(g.key)}
                      testId={`group-${g.key}`}
                    />
                  )}
                  {!closed.has(g.key) && <ul className="m-0 flex list-none flex-col p-0">{g.rows.map(row)}</ul>}
                </li>
              ))
            )}
            {isFetchingNextPage && (
              <li className="flex h-14 items-center px-4">
                <Skeleton className="h-3 w-48" />
              </li>
            )}
          </ul>
          {!list.isPending && all.length === 0 && !hasNextPage && (
            <EmptyView
              testId="list-empty"
              className="flex-1"
              icon={
                inTrash ? (
                  <Trash2Icon aria-hidden className="size-6.5 text-faint" />
                ) : inSpam ? (
                  <ShieldAlertIcon aria-hidden className="size-6.5 text-faint" />
                ) : (
                  <MessagesSquareIcon aria-hidden className="size-6.5 text-faint" />
                )
              }
              text={
                f.filtered || chip === "snoozed" || chip === "done"
                  ? undefined
                  : inTrash
                    ? t`Deleted conversations stay here for 30 days.`
                    : inSpam
                      ? t`Conversations marked as spam land here.`
                      : t`New messages show up here.`
              }
              title={
                f.q ? (
                  <Trans>Nothing matches your search here.</Trans>
                ) : f.narrowed || f.unreadOnly ? (
                  <Trans>Nothing matches these filters.</Trans>
                ) : (
                  empty[view.id ? "all" : chip]
                )
              }
              action={
                f.filtered && (
                  <Button variant="line" size="bar-tall" onClick={f.clear} data-testid="clear-filters">
                    <Trans>Clear search and filters</Trans>
                  </Button>
                )
              }
            />
          )}
          <div ref={sentinel} className="h-px" />
          <ErrorLine error={isSearchError(list.error) ? null : list.error} className="px-4 py-2" />
        </div>
      </div>
      <BulkBar selection={sel} busy={busy} placement="dock" actions={bulkActions} />
      {confirmDialog}
      <BulkFailuresDialog failures={failures} rows={rows} onClose={() => setFailures([])} />
      {linking && <LinkIncidentDialog conversationIds={chosen} onClose={() => setLinking(false)} onDone={sel.stop} />}
    </nav>
  )
}
