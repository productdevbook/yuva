import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, CodeIcon, LightbulbIcon, PaperclipIcon, RotateCcwIcon, Trash2Icon } from "lucide-react"
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router"

import { ErrorLine, toast, useConfirm, useContactName } from "@/components/common"
import { BulkBar } from "@/components/common/BulkBar"
import { EmptyView } from "@/components/common/EmptyView"
import { GroupHeader } from "@/components/common/GroupHeader"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { MoreMenu } from "@/components/common/MoreMenu"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { ProductScopeCrumb, useProductScope } from "@/components/common/ProductFilter"
import { FEEDBACK_KEYS, keyLabel, SHORTCUTS } from "@/components/common/ShortcutSheet"
import { useErrorText } from "@/components/common/text"
import { FilterButton, FilterField, type ActiveFilter } from "@/components/shell/FilterChips"
import { InlineSearch } from "@/components/shell/InlineSearch"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { useClosedGroups } from "@/features/broadcasts/BroadcastsFrame"
import { ScoreMark } from "@/features/conversation/Feedback"
import { IdeaMark } from "@/features/conversation/IdeaChip"
import { FeedbackShell } from "@/features/feedback/FeedbackFrame"
import {
  CategoryPill,
  feedbackPlace,
  ProgressPill,
  useFeedbackTypes,
  type FeedbackCategoryFilter,
} from "@/features/feedback/FeedbackList"
import { useListCursor } from "@/features/inbox/listCursor"
import { Ago } from "@/components/common/Ago"
import { useBulkUpdateConversations, useConversations } from "@/features/inbox/queries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useSelection } from "@/hooks/use-selection"
import type { ConversationListItem } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useChannelMap, useInboxes } from "@/lib/workspace"

const FeedbackFormDialog = lazy(() => import("@/features/feedback/FeedbackFormDialog"))

let remembered = { search: "", y: 0 }

export function feedbackBack() {
  return `/feedback${remembered.search}`
}

function useDebounced(value: string, ms: number) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return v
}

function Row({
  c,
  cursor,
  checked,
  selecting,
  showCategory,
  onToggle,
  onOpen,
}: {
  c: ConversationListItem
  cursor: boolean
  checked: boolean
  selecting: boolean
  showCategory: boolean
  onToggle: (range: boolean) => void
  onOpen: () => void
}) {
  const { t } = useLingui()
  const channel = useChannelMap().get(c.channel_id ?? "")
  const contactName = useContactName()
  const name = contactName(c, channel, c.contact.name, c.contact.email)
  const f = c.feedback
  const where = feedbackPlace(f)
  const answered = c.last_message?.author_type === "member" || c.last_message?.author_type === "bot"
  const text = (f?.text || c.subject).split("\n")[0]
  return (
    <ListRow
      onClick={onOpen}
      rowId={c.id}
      cursor={cursor}
      unread={c.unread}
      check={{ checked, selecting, name: text, onToggle }}
      testId="feedback-row"
      icon={
        <span
          className={cn("size-2 rounded-full bg-brand", !c.unread && "invisible")}
          aria-label={c.unread ? t`Unread` : undefined}
          data-testid={c.unread ? "row-unread" : undefined}
        />
      }
      title={<span dir="auto">{text}</span>}
      secondary={
        <>
          {name}
          {where && ` · ${where}`}
          {answered && (
            <span className="ms-1.5 inline-flex items-center gap-0.5 text-ok" data-testid="feedback-answered">
              <CheckIcon aria-hidden className="size-3" />
              <Trans>answered</Trans>
            </span>
          )}
        </>
      }
      labels={
        <>
          {!!f?.attachment_count && (
            <span
              className="inline-flex items-center gap-0.5 text-caption text-muted-foreground"
              title={t`Screenshots attached`}
              data-testid="feedback-attachments"
            >
              <PaperclipIcon className="size-3" aria-label={t`Screenshots attached`} />
              {f.attachment_count}
            </span>
          )}
          {f?.score ? <ScoreMark score={f.score} /> : null}
          {f && showCategory && <CategoryPill category={f.category} inboxId={c.inbox_id} />}
          {c.idea && <IdeaMark idea={c.idea} pill className="max-w-44" />}
          {f?.progress && <ProgressPill progress={f.progress} />}
        </>
      }
      date={<Ago iso={c.last_activity_at} />}
    />
  )
}

export function FeedbackHome() {
  const { t, i18n } = useLingui()
  const navigate = useNavigate()
  const errorText = useErrorText()
  const inboxes = useInboxes().data
  const { chosen, inboxId, params, set } = useProductScope()
  const q = params.get("q") ?? ""
  const resolved = params.get("status") === "resolved"
  const type = params.get("type") ?? ""
  const query = useDebounced(q.trim(), 250)
  const [form, setForm] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const [closed, toggleGroup] = useClosedGroups()
  const list = useConversations({
    kind: ["feedback"],
    status: resolved ? ["closed"] : ["open", "pending"],
    category: type || undefined,
    inbox_id: inboxId || undefined,
    q: query || undefined,
  })
  const items = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data])
  const { types, open: openCount } = useFeedbackTypes(inboxId, (type || "all") as FeedbackCategoryFilter)
  const typeName = (k: string) => types.find((x) => x.key === k)?.name ?? k
  const order = types.map((x) => x.key as string)
  const keys = [...new Set(items.map((c) => c.feedback?.category ?? "other"))].sort(
    (a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999)
  )
  const groups = keys.map((k) => ({ key: k, rows: items.filter((c) => (c.feedback?.category ?? "other") === k) }))
  const grouped = !type && groups.length > 1
  const rows = groups.flatMap((g) => (grouped && closed.has(g.key) ? [] : g.rows))
  const scope = `${inboxId}|${query}|${resolved}|${type}`
  const selection = useSelection(
    rows.map((c) => c.id),
    scope
  )
  const selecting = selection.selecting || selection.count > 0
  const bulk = useBulkUpdateConversations()
  const [confirm, confirmDialog] = useConfirm()
  const listRef = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const open = (id: string) => {
    remembered = { search: params.toString() ? `?${params.toString()}` : "", y: listRef.current?.scrollTop ?? 0 }
    navigate(`/feedback/${id}`)
  }
  const { cursorId, setCursorId, moveCursor } = useListCursor(rows, null, open, !form, listRef, true, true)
  const [seen, setSeen] = useState(scope)
  if (seen !== scope) {
    setSeen(scope)
    setCursorId(null)
  }
  useLayoutEffect(() => {
    if (remembered.y && listRef.current) listRef.current.scrollTop = remembered.y
    remembered = { ...remembered, y: 0 }
  }, [])
  const failed = (e: unknown) => toast(errorText(e))
  const closeKey = keyLabel(SHORTCUTS.close).join("")
  const setStatus = (ids: string[], status: "open" | "closed") =>
    bulk.mutate(
      { conversation_ids: ids, status },
      {
        onSuccess: (r) => {
          const done = r.updated.map((c) => c.id)
          selection.stop()
          toast(status === "closed" ? t`${done.length} resolved` : t`${done.length} reopened`, () =>
            bulk.mutate(
              { conversation_ids: done, status: status === "closed" ? "open" : "closed" },
              { onError: failed }
            )
          )
        },
        onError: failed,
      }
    )
  const setTrashed = (ids: string[], trashed: boolean, after?: (done: string[]) => void) =>
    bulk.mutate(
      { conversation_ids: ids, trashed },
      { onSuccess: (r) => after?.(r.updated.map((c) => c.id)), onError: failed }
    )
  const chosenIds = selection.chosen
  const n = chosenIds.length
  const toggleStatus = () => n > 0 && setStatus(chosenIds, resolved ? "open" : "closed")
  const trash = () => {
    if (n === 0) return
    const ids = [...chosenIds]
    confirm({
      title: <Trans>Move {n} to the Trash?</Trans>,
      description: (
        <Trans>
          They disappear for your team. You can restore them from the Trash for 30 days, then they are deleted for good
          with their messages and files.
        </Trans>
      ),
      confirm: <Trans>Move to the Trash</Trans>,
      run: () =>
        setTrashed(ids, true, (done) => {
          selection.stop()
          toast(t`${done.length} moved to the Trash`, () => setTrashed(done, false))
        }),
    })
  }
  useHotkeys(
    {
      [SHORTCUTS.search]: () => search.current?.focus(),
      [SHORTCUTS.select]: () => cursorId && selection.toggle(cursorId),
      [FEEDBACK_KEYS.form]: () => setForm(true),
      ...(n > 0
        ? { [SHORTCUTS.close]: toggleStatus, [SHORTCUTS.trash]: trash, Escape: selection.stop }
        : selection.selecting
          ? { Escape: selection.stop }
          : {}),
    },
    !form
  )
  const anyFilter = !!(q || chosen || resolved || type)
  const clearFilters = () => {
    set("q", "")
    set("inbox", "")
    set("status", "")
    set("type", "")
  }
  const fmt = new Intl.NumberFormat(i18n.locale)
  const product = inboxes?.find((i) => i.id === chosen)
  const chips: ActiveFilter[] = [
    ...(product
      ? [
          {
            key: "inbox",
            label: t`Product`,
            value: product.name,
            color: product.branding.color ?? "",
            onRemove: () => set("inbox", ""),
          },
        ]
      : []),
    ...(resolved ? [{ key: "status", label: t`Status`, value: t`Resolved`, onRemove: () => set("status", "") }] : []),
    ...(type ? [{ key: "type", label: t`Type`, value: typeName(type), onRemove: () => set("type", "") }] : []),
  ]
  return (
    <FeedbackShell
      view="feedback"
      testId="feedback-page"
      scrollRef={listRef}
      scope={<ProductScopeCrumb value={chosen} onChange={(id) => set("inbox", id)} support look="chip" />}
      chips={chips}
      onClearChips={clearFilters}
      filter={
        <FilterButton
          look="icon"
          panel="form"
          open={filterOpen}
          onOpenChange={setFilterOpen}
          active={chips.length}
          shortcut="F"
        >
          <div className="flex flex-col gap-2.5" data-testid="feedback-filters">
            <FilterField label={<Trans>Status</Trans>}>
              {(id) => (
                <NativeSelect
                  id={id}
                  size="sm"
                  value={resolved ? "resolved" : ""}
                  onChange={(e) => set("status", e.target.value)}
                  className="w-36"
                  data-testid="feedback-status"
                >
                  <NativeSelectOption value="">{t`Open`}</NativeSelectOption>
                  <NativeSelectOption value="resolved">{t`Resolved`}</NativeSelectOption>
                </NativeSelect>
              )}
            </FilterField>
            <FilterField label={<Trans>Type</Trans>}>
              {(id) => (
                <NativeSelect
                  id={id}
                  size="sm"
                  value={type}
                  onChange={(e) => set("type", e.target.value)}
                  className="w-36"
                  data-testid="feedback-type"
                >
                  <NativeSelectOption value="">{t`Every type`}</NativeSelectOption>
                  {types
                    .filter((x) => x.key !== "all")
                    .map((x) => (
                      <NativeSelectOption key={x.key} value={x.key}>
                        {resolved || inboxId ? x.name : `${x.name} · ${fmt.format(openCount(x.key))}`}
                      </NativeSelectOption>
                    ))}
                </NativeSelect>
              )}
            </FilterField>
          </div>
        </FilterButton>
      }
      actions={
        <MoreMenu
          actions={[
            {
              key: "form",
              label: <Trans>Feedback form</Trans>,
              icon: <CodeIcon aria-hidden />,
              shortcut: FEEDBACK_KEYS.form,
              onClick: () => setForm(true),
              testId: "feedback-form",
            },
          ]}
        />
      }
      tools={
        <InlineSearch
          value={q}
          onChange={(v) => set("q", v)}
          inputRef={search}
          placeholder={t`Search feedback…`}
          label={t`Search feedback`}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault()
              moveCursor(e.key === "ArrowDown" ? 1 : -1)
            } else if (e.key === "Enter" && rows[0]) {
              e.preventDefault()
              open(cursorId ?? rows[0].id)
            }
          }}
          testId="list-search"
        />
      }
    >
      <section aria-label={t`Feedback`} className="flex min-w-0 flex-1 flex-col" data-testid="feedback-list">
        {list.isPending ? (
          <div aria-busy>
            <ListSkeleton />
          </div>
        ) : list.error && items.length === 0 ? (
          <EmptyView
            title={<ErrorLine error={list.error} />}
            action={
              <Button variant="line" size="bar" onClick={() => void list.refetch()}>
                <Trans>Try again</Trans>
              </Button>
            }
          />
        ) : items.length === 0 ? (
          <EmptyView
            look="hero"
            icon={<LightbulbIcon aria-hidden className="size-6.5 text-faint" />}
            testId="list-empty"
            title={
              query ? (
                <Trans>Nothing matches your search here.</Trans>
              ) : resolved ? (
                <Trans>Nothing is resolved yet.</Trans>
              ) : (
                <Trans>No open feedback.</Trans>
              )
            }
            text={!anyFilter && <Trans>Bugs, ideas and praise sent from your apps and pages land here.</Trans>}
            action={
              anyFilter && (
                <Button variant="line" size="bar" onClick={clearFilters} data-testid="feedback-clear">
                  <Trans>Clear filters</Trans>
                </Button>
              )
            }
          />
        ) : (
          <>
            <SelectAllRow selection={selection} total={rows.length} label={t`Select all`}>
              <Trans>Select all</Trans>
            </SelectAllRow>
            <ul className="m-0 flex list-none flex-col p-0" data-testid="list">
              {groups.map((g) => (
                <li key={g.key} className="flex flex-col" data-testid="list-group">
                  {grouped && (
                    <GroupHeader
                      name={typeName(g.key)}
                      count={g.rows.length}
                      open={!closed.has(g.key)}
                      onToggle={() => toggleGroup(g.key)}
                      testId={`group-${g.key}`}
                    />
                  )}
                  {!(grouped && closed.has(g.key)) && (
                    <ul className="m-0 flex list-none flex-col p-0">
                      {g.rows.map((c) => (
                        <Row
                          key={c.id}
                          c={c}
                          cursor={c.id === cursorId}
                          checked={selection.has(c.id)}
                          selecting={selecting}
                          showCategory={!grouped}
                          onToggle={(range) => selection.toggle(c.id, range)}
                          onOpen={() => (selection.count > 0 ? selection.toggle(c.id) : open(c.id))}
                        />
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        <ErrorLine error={list.data ? list.error : null} className="px-4 py-2" />
        {list.hasNextPage && (
          <div className="px-4 py-3">
            <Button
              variant="line"
              size="bar"
              onClick={() => void list.fetchNextPage()}
              disabled={list.isFetchingNextPage}
            >
              <Trans>Load more</Trans>
            </Button>
          </div>
        )}
      </section>
      <BulkBar
        selection={selection}
        busy={bulk.isPending}
        placement="sticky"
        actions={[
          {
            key: "status",
            label: resolved ? <Trans>Reopen</Trans> : <Trans>Resolve</Trans>,
            icon: resolved ? <RotateCcwIcon aria-hidden /> : <CheckIcon aria-hidden />,
            disabled: n === 0 || bulk.isPending,
            onClick: toggleStatus,
            title: resolved ? t`Reopen (${closeKey})` : t`Resolve (${closeKey})`,
            testId: resolved ? "reopen-selected" : "resolve-selected",
          },
          {
            key: "trash",
            label: <Trans>Move to the Trash</Trans>,
            icon: <Trash2Icon aria-hidden />,
            bad: true,
            disabled: n === 0 || bulk.isPending,
            onClick: trash,
            title: t`Move to the Trash (#)`,
            testId: "trash-selected",
          },
        ]}
      />
      {confirmDialog}
      {form && (
        <Suspense fallback={null}>
          <FeedbackFormDialog onClose={() => setForm(false)} />
        </Suspense>
      )}
    </FeedbackShell>
  )
}
