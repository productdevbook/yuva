import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { ListChecksIcon, UploadIcon } from "lucide-react"
import { useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router"

import { ErrorLine, toast } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { FormGrid, FormPage } from "@/components/common/FormPage"
import { GroupHeader } from "@/components/common/GroupHeader"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { ListRow } from "@/components/common/ListRow"
import { ProductScopeCrumb, useProductScope } from "@/components/common/ProductFilter"
import { LIST_KEYS, SHORTCUTS } from "@/components/common/ShortcutSheet"
import { InlineSearch } from "@/components/shell/InlineSearch"
import { PageHeader, ShortcutTip } from "@/components/shell/PageHeader"
import { ViewTabs } from "@/components/shell/ViewTabs"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useNumber } from "@/features/broadcasts/BroadcastParts"
import { useClosedGroups, useViewNames, withParam } from "@/features/broadcasts/BroadcastsFrame"
import {
  canSend,
  InboxField,
  NameFields,
  nameTaken,
  RulesToggles,
  SenderPicker,
  type Rules,
} from "@/features/broadcasts/ListForm"
import { NeedsSender } from "@/features/broadcasts/ListParts"
import {
  listLink,
  useArchiveList,
  useGrowth,
  useInboxChannels,
  useLists,
  useSender,
  useSetList,
} from "@/features/broadcasts/queries"
import { useListCursor } from "@/features/inbox/listCursor"
import { idempotencyKey } from "@/features/setup/draft"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { api, unwrap, type MailingList } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

const VIEWS = ["lists", "archived"] as const
type View = (typeof VIEWS)[number]

function Row({ l, cursor }: { l: MailingList; cursor: boolean }) {
  const { t } = useLingui()
  const num = useNumber()
  const { canManage } = useSession()
  const inbox = (useInboxes().data ?? []).find((i) => i.id === l.inbox_id)
  const from = useSender(l.inbox_id, l.channel_id)
  const growth = useGrowth(l.id, 30).data
  const restore = useArchiveList(l.id)
  const fresh = (growth?.days ?? []).reduce((n, d) => n + (l.double_opt_in ? d.confirmed : d.new), 0)
  const added = num(fresh)
  const archived = !!l.archived_at
  const n = l.counts.subscribed
  const left = num(l.counts.unsubscribed)
  const facts = [
    plural(n, { one: "# person", other: "# people" }),
    !archived && l.counts.unsubscribed > 0 ? t`${left} unsubscribed` : "",
  ].filter(Boolean)
  const sub = [
    l.double_opt_in ? t`Double opt-in` : t`Single opt-in`,
    l.public ? t`Public` : t`Private`,
    from ? t`From ${from}` : t`No sender yet`,
  ].join(" · ")
  return (
    <ListRow
      to={listLink(l.id)}
      rowId={l.id}
      cursor={cursor}
      testId="lists-card"
      icon={<ListChecksIcon aria-hidden className="size-4 text-muted-foreground" />}
      title={
        <span dir="auto" title={inbox?.name}>
          {l.name}
        </span>
      }
      secondary={<span className={from ? undefined : "text-warn"}>{sub}</span>}
      labels={
        <>
          {from && !l.sender_ready && !archived && <NeedsSender />}
          {restore.error ? (
            <ErrorLine error={restore.error} />
          ) : (
            growth && (
              <span className="text-caption text-ok tabular-nums">
                <Trans>+{added} this month</Trans>
              </span>
            )
          )}
        </>
      }
      meta={<span className="tabular-nums">{facts.join(" · ")}</span>}
      action={
        archived &&
        canManage && (
          <Button
            variant="line"
            size="bar"
            disabled={restore.isPending}
            onClick={() => restore.mutate(false, { onSuccess: () => toast(t`List restored`) })}
            data-testid="list-restore"
          >
            <Trans>Restore</Trans>
          </Button>
        )
      }
    />
  )
}

function NewListForm({ inboxId, onClose }: { inboxId: string; onClose: () => void }) {
  const navigate = useNavigate()
  const setList = useSetList()
  const inboxes = useInboxes().data ?? []
  const [inbox, setInbox] = useState(inboxId || inboxes[0]?.id || "")
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [rules, setRules] = useState<Rules>({ double_opt_in: true, public: true, welcome: true, commercial: true })
  const channels = useInboxChannels(inbox).data
  const ready = channels?.find(canSend)
  const [channel, setChannel] = useState<string | null>(null)
  const channelId = channel ?? ready?.id ?? ""
  const [key] = useState(() => crypto.randomUUID())
  const create = useMutation({
    mutationFn: () => {
      const body = {
        inbox_id: inbox,
        name: name.trim(),
        description: description.trim(),
        ...rules,
        channel_id: channelId || undefined,
      }
      return unwrap(
        api.POST("/v1/lists", { body, params: { header: { "Idempotency-Key": idempotencyKey(key, "list", body) } } })
      )
    },
    onSuccess: (l) => {
      setList(l)
      onClose()
      navigate(listLink(l.id))
    },
  })
  return (
    <FormPage
      inline
      title={<Trans>New list</Trans>}
      description={
        <Trans>People join it on your forms, by import or through the API. Each keeps a consent record.</Trans>
      }
      submit={<Trans>Create list</Trans>}
      ready={!!name.trim() && !!inbox}
      busy={create.isPending}
      error={nameTaken(create.error) ? null : create.error}
      onCancel={onClose}
      onSubmit={() => create.mutate()}
      testId="new-list"
    >
      <NameFields
        name={name}
        description={description}
        onChange={(p) => {
          if (p.name !== undefined) setName(p.name)
          if (p.description !== undefined) setDescription(p.description)
        }}
        taken={nameTaken(create.error)}
        autoFocus
      />
      <FormGrid>
        {inboxes.length > 1 && (
          <InboxField
            value={inbox}
            onChange={(id) => {
              setInbox(id)
              setChannel(null)
            }}
          />
        )}
        <SenderPicker inboxId={inbox} value={channelId} onChange={setChannel} invalid={false} />
      </FormGrid>
      <RulesToggles values={rules} onChange={(p) => setRules({ ...rules, ...p })} />
    </FormPage>
  )
}

export function ListsOverview() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { canManage } = useSession()
  const views = useViewNames()
  const num = useNumber()
  const inboxes = useInboxes().data
  const { chosen, inboxId, params, set } = useProductScope()
  const raw = params.get("tab") as View | null
  const view: View = raw && VIEWS.includes(raw) ? raw : "lists"
  const archived = view === "archived"
  const q = params.get("q") ?? ""
  const lists = useLists(inboxId, archived)
  const open = useLists(inboxId, false)
  const gone = useLists(inboxId, true)
  const [closed, toggleGroup] = useClosedGroups()
  const loaded = useMemo(() => lists.data?.pages.flatMap((p) => p.items) ?? [], [lists.data])
  const needle = q.trim().toLowerCase()
  const matching = loaded.filter((l) => !needle || l.name.toLowerCase().includes(needle))
  const byProduct = !inboxId && (inboxes?.length ?? 0) > 1
  const groups = byProduct
    ? (inboxes ?? [])
        .map((i) => ({
          key: i.id,
          name: i.name,
          color: i.branding.color ?? "",
          rows: matching.filter((l) => l.inbox_id === i.id),
        }))
        .filter((g) => g.rows.length > 0)
    : [{ key: "all", name: "", color: "", rows: matching }]
  const grouped = groups.length > 1
  const items = groups.flatMap((g) => (grouped && closed.has(g.key) ? [] : g.rows))
  const importable = open.data?.pages.flatMap((p) => p.items) ?? []
  const [creating, setCreating] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const importButton = useRef<HTMLButtonElement>(null)
  const go = (id: string) => navigate(listLink(id))
  const { cursorId, setCursorId, moveCursor, openCursor } = useListCursor(
    items,
    null,
    go,
    !creating,
    listRef,
    true,
    true
  )
  const [scope, setScope] = useState(`${view}|${inboxId}|${q}`)
  if (scope !== `${view}|${inboxId}|${q}`) {
    setScope(`${view}|${inboxId}|${q}`)
    setCursorId(null)
  }
  const startImport = () => {
    if (importable.length === 1) navigate(listLink(importable[0].id, "import"))
    else importButton.current?.click()
  }
  useHotkeys(
    {
      ...(canManage ? { [LIST_KEYS.create]: () => setCreating(true) } : {}),
      ...(canManage && importable.length > 0 ? { [LIST_KEYS.import]: startImport } : {}),
      [LIST_KEYS.lists]: () => set("tab", ""),
      [LIST_KEYS.archived]: () => set("tab", "archived"),
      [SHORTCUTS.search]: () => search.current?.focus(),
    },
    !creating
  )
  const anyFilter = !!(q || chosen)
  const clearFilters = () => {
    set("q", "")
    set("inbox", "")
  }
  const sized = (x: typeof open) =>
    x.data && !x.hasNextPage ? x.data.pages.reduce((n, p) => n + p.items.length, 0) : undefined
  const tabs = [
    {
      key: "lists",
      label: t`In use`,
      to: withParam(params, "/broadcasts/lists", "tab", ""),
      count: sized(open),
      testId: "lists-tab-lists",
    },
    {
      key: "archived",
      label: t`Archived`,
      to: withParam(params, "/broadcasts/lists", "tab", "archived"),
      count: sized(gone),
      testId: "lists-tab-archived",
    },
  ]
  const importLabel = t`Import CSV`
  const importAction =
    canManage &&
    (importable.length > 1 ? (
      <DropdownMenu>
        <ShortcutTip label={importLabel} shortcut={LIST_KEYS.import}>
          <DropdownMenuTrigger
            ref={importButton}
            render={<Button variant="faint" size="icon-bar" />}
            aria-label={importLabel}
            data-testid="lists-home-import"
          >
            <UploadIcon aria-hidden />
          </DropdownMenuTrigger>
        </ShortcutTip>
        <DropdownMenuContent align="end" className="min-w-56" data-testid="lists-import-dialog">
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              <Trans>Pick the list the people join.</Trans>
            </DropdownMenuLabel>
            {importable.map((l) => (
              <DropdownMenuItem key={l.id} onClick={() => navigate(listLink(l.id, "import"))}>
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                <span className="text-small text-muted-foreground tabular-nums">{num(l.counts.subscribed)}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    ) : (
      importable.length === 1 && (
        <ShortcutTip label={importLabel} shortcut={LIST_KEYS.import}>
          <Button
            variant="faint"
            size="icon-bar"
            onClick={startImport}
            aria-label={importLabel}
            data-testid="lists-home-import"
          >
            <UploadIcon aria-hidden />
          </Button>
        </ShortcutTip>
      )
    ))
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid="lists-home">
      <PageHeader
        title={t`Subscribers and lists`}
        actions={importAction}
        primary={
          canManage ? { label: t`New list`, onClick: () => setCreating(true), testId: "lists-home-new" } : undefined
        }
        testId="lists-head"
      />
      <ViewTabs tabs={tabs} current={view} label={views.lists}>
        <ProductScopeCrumb value={chosen} onChange={(id) => set("inbox", id)} look="chip" />
        <InlineSearch
          value={q}
          onChange={(v) => set("q", v)}
          inputRef={search}
          placeholder={t`Search lists…`}
          label={t`Search lists`}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault()
              moveCursor(e.key === "ArrowDown" ? 1 : -1)
            } else if (e.key === "Enter") {
              e.preventDefault()
              openCursor()
            }
          }}
          testId="lists-search"
        />
      </ViewTabs>
      <div ref={listRef} className="pb-page flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid="list">
        {creating && (
          <div className="px-4 pt-3 phone:px-3">
            <NewListForm inboxId={inboxId} onClose={() => setCreating(false)} />
          </div>
        )}
        <ul
          className="m-0 flex list-none flex-col p-0"
          aria-label={views.lists}
          aria-busy={lists.isPending}
          data-testid="lists-table"
        >
          {lists.isPending ? (
            <ListSkeleton />
          ) : (
            groups.map((g) => (
              <li key={g.key} className="flex flex-col" data-testid="list-group">
                {grouped && (
                  <GroupHeader
                    name={g.name}
                    count={g.rows.length}
                    color={g.color}
                    open={!closed.has(g.key)}
                    onToggle={() => toggleGroup(g.key)}
                    testId={`group-${g.key}`}
                  />
                )}
                {!(grouped && closed.has(g.key)) && (
                  <ul className="m-0 flex list-none flex-col p-0">
                    {g.rows.map((l) => (
                      <Row key={l.id} l={l} cursor={l.id === cursorId} />
                    ))}
                  </ul>
                )}
              </li>
            ))
          )}
        </ul>
        {lists.error && !lists.data ? (
          <ErrorLine error={lists.error} className="px-4 py-4" />
        ) : (
          !lists.isPending &&
          matching.length === 0 && (
            <EmptyView
              look="hero"
              icon={<ListChecksIcon aria-hidden className="size-6.5 text-faint" />}
              testId="lists-empty"
              title={
                needle ? (
                  <Trans>No list matches “{q}”.</Trans>
                ) : archived ? (
                  <Trans>No archived lists</Trans>
                ) : (
                  <Trans>No mailing lists yet</Trans>
                )
              }
              text={
                !needle &&
                !archived &&
                (canManage ? (
                  <Trans>Who agreed to hear from you, with consent recorded</Trans>
                ) : (
                  <span data-testid="lists-read-only">
                    <Trans>Owners and admins create lists, add subscribers and send broadcasts.</Trans>
                  </span>
                ))
              }
              action={
                anyFilter && (
                  <Button variant="line" size="bar" onClick={clearFilters} data-testid="lists-clear">
                    <Trans>Clear filters</Trans>
                  </Button>
                )
              }
            />
          )
        )}
        {lists.hasNextPage && (
          <div className="px-4 py-3">
            <Button
              variant="line"
              size="bar"
              onClick={() => void lists.fetchNextPage()}
              disabled={lists.isFetchingNextPage}
            >
              <Trans>Load more</Trans>
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
