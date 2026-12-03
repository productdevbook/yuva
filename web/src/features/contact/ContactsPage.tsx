import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowLeftRightIcon, ContactIcon, UsersIcon } from "lucide-react"
import { useCallback, useMemo, useRef, useState } from "react"
import { Link, useLocation, useNavigate, useSearchParams } from "react-router"

import { useShell } from "@/app/shell"
import { ContactAvatar, ErrorLine, toast } from "@/components/common"
import { autoOpen } from "@/components/common/autoOpen"
import { DetailLayout } from "@/components/common/DetailLayout"
import { EmptyView } from "@/components/common/EmptyView"
import { FormPage } from "@/components/common/FormPage"
import { ListDetail } from "@/components/common/ListDetail"
import { ListPager } from "@/components/common/ListPager"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { PreviewBar } from "@/components/common/PreviewBar"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { ToneChip } from "@/components/common/ToneChip"
import { PropertiesPanel, useDetailsPanel } from "@/components/common/PropertiesPanel"
import { SHORTCUTS } from "@/components/common/ShortcutSheet"
import { formatDateTime, formatShort, useErrorText } from "@/components/common/text"
import { DisplayMenu, useDisplay } from "@/components/shell/DisplayMenu"
import { FilterButton, FilterChips, FilterField, type ActiveFilter } from "@/components/shell/FilterChips"
import { InlineSearch } from "@/components/shell/InlineSearch"
import { PageHeader } from "@/components/shell/PageHeader"
import { ViewTabs, type ViewTab } from "@/components/shell/ViewTabs"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { ContactBulkBar } from "@/features/contact/ContactBulk"
import { ContactDetail, ContactInfo } from "@/features/contact/ContactDetail"
import { MergeContactDialog } from "@/features/contact/MergeContactDialog"
import { useContact, useContactDirectory, useCreateContact, type DirectoryFilter } from "@/features/contact/queries"
import { contactName } from "@/features/contact/Section"
import { ListMenu } from "@/features/inbox/ChatList"
import { useInboxFilter } from "@/features/inbox/inboxFilter"
import { useListCursor } from "@/features/inbox/listCursor"
import { useDebounced } from "@/hooks/use-debounced"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useIsPhone } from "@/hooks/use-media-query"
import { useSelection } from "@/hooks/use-selection"
import type { Contact } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

const PEOPLE_VIEWS = ["all", "customers", "visitors", "recent", "duplicates"] as const
type PeopleView = (typeof PEOPLE_VIEWS)[number]

function viewOf(params: URLSearchParams): PeopleView {
  const v = params.get("tab")
  return PEOPLE_VIEWS.find((x) => x === v) ?? "all"
}

function usePeopleViewNames(): Record<PeopleView, string> {
  const { t } = useLingui()
  return {
    all: t`All people`,
    customers: t`Customers`,
    visitors: t`Visitors`,
    recent: t`Recently active`,
    duplicates: t`Duplicates`,
  }
}

const FILTERS = ["q", "inbox", "plan", "country", "open", "blocked", "undeliverable"]

function attr(c: Contact, key: string) {
  const v = c.attributes?.[key]
  return typeof v === "string" && v.trim() ? v.trim() : undefined
}

function countryOf(c: Contact, locale: string) {
  const own = attr(c, "country")
  if (own) return own
  const region = c.locale?.split(/[-_]/)[1]
  if (!region) return undefined
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(region.toUpperCase())
  } catch {
    return undefined
  }
}

const DISMISSED = "contacts-not-same"

function readDismissed(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(DISMISSED) ?? "[]")
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []
  } catch {
    return []
  }
}

type Pair = { key: string; a: Contact; b: Contact; inbox?: string }

function useDuplicates(items: Contact[], dismissed: string[]) {
  const inboxes = useInboxes().data
  return useMemo(() => {
    const groups = new Map<string, Contact[]>()
    for (const c of items) {
      const n = c.name?.trim().toLocaleLowerCase()
      if (!n) continue
      groups.set(n, [...(groups.get(n) ?? []), c])
    }
    const pairs: Pair[] = []
    for (const g of groups.values()) {
      if (g.length < 2) continue
      const sorted = [...g].sort((x, y) => (y.activity?.conversations ?? 0) - (x.activity?.conversations ?? 0))
      const [a, ...rest] = sorted
      for (const b of rest) {
        const key = [a.id, b.id].sort().join(":")
        if (dismissed.includes(key)) continue
        const shared = a.inboxes.find((i) => b.inboxes.some((j) => j.id === i.id))
        pairs.push({ key, a, b, inbox: shared ? inboxes?.find((i) => i.id === shared.id)?.name : undefined })
      }
    }
    return pairs
  }, [items, dismissed, inboxes])
}

function usePeopleScope() {
  const [params] = useSearchParams()
  const [global] = useInboxFilter()
  const inboxes = useInboxes().data
  const picked = params.get("inbox") ?? ""
  const chosen = inboxes?.some((i) => i.id === picked) ? picked : ""
  return { chosen, inboxId: chosen || global, global }
}

function useDuplicatePairs(dismissed: string[] = readDismissed()) {
  const { inboxId } = usePeopleScope()
  const everyone = useContactDirectory("", {}, inboxId, "last_seen")
  const all = useMemo(() => everyone.data?.pages.flatMap((p) => p.items) ?? [], [everyone.data])
  const pairs = useDuplicates(all, dismissed)
  return { everyone, pairs, complete: !!everyone.data && !everyone.hasNextPage }
}

const PANEL_KEY = "people-panel"

function usePanel() {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(PANEL_KEY) !== "closed"
    } catch {
      return true
    }
  })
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

function ContactRow({
  c,
  to,
  current,
  cursor,
  checked,
  selecting,
  onToggle,
}: {
  c: Contact
  to: string
  current: boolean
  cursor: boolean
  checked: boolean
  selecting: boolean
  onToggle?: (range: boolean) => void
}) {
  const { t, i18n } = useLingui()
  const name = contactName(c, t`Unnamed contact`)
  const sub = c.emails[0] && c.emails[0] !== name ? c.emails[0] : (c.external_ids[0]?.external_id ?? "")
  const seen = c.activity?.last_seen_at
  const open = c.activity?.open_conversations ?? 0
  const count = c.activity?.conversations ?? 0
  const company = attr(c, "company")
  const plan = attr(c, "plan")
  const n = count
  const conversations = n === 1 ? t`1 conversation` : t`${n} conversations`
  return (
    <ListRow
      variant="queue"
      to={to}
      rowId={c.id}
      current={current}
      cursor={cursor}
      check={onToggle && { checked, selecting, name, onToggle }}
      testId="contact-row"
      icon={<ContactAvatar id={c.id} name={name} className="size-6.5 text-caption font-semibold" />}
      sender={<span data-testid="contact-open">{name}</span>}
      title={company ?? (sub || <Trans>Visitor</Trans>)}
      labels={
        (c.blocked || c.undeliverable.length > 0 || plan) && (
          <>
            {c.blocked && (
              <ToneChip tone="bad">
                <Trans>Blocked</Trans>
              </ToneChip>
            )}
            {c.undeliverable.length > 0 && (
              <ToneChip tone="warn">
                <Trans>Undeliverable</Trans>
              </ToneChip>
            )}
            {plan && <ToneChip tone="raise">{plan}</ToneChip>}
          </>
        )
      }
      secondary={
        <>
          {conversations}
          {open > 0 && (
            <span className="text-brand" data-testid="contact-open-count">
              {" · "}
              {t`${open} open`}
            </span>
          )}
        </>
      }
      date={
        seen && (
          <time dateTime={seen} title={formatDateTime(seen, i18n.locale)}>
            {formatShort(seen, i18n.locale)}
          </time>
        )
      }
    />
  )
}

function Side({ c }: { c: Contact }) {
  const { t } = useLingui()
  const name = contactName(c, t`Unnamed contact`)
  const products = c.inboxes.map((i) => i.name).join(", ")
  const n = c.activity?.conversations ?? 0
  const { search } = useLocation()
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <ContactAvatar id={c.id} name={name} className="size-8.5 shrink-0 text-caption font-semibold" />
      <span className="flex min-w-0 flex-col leading-snug">
        <Link to={`/contacts/${c.id}${search}`} className="truncate text-body font-semibold hover:underline">
          {name}
        </Link>
        <span className="truncate text-caption text-muted-foreground">{c.emails[0] ?? <Trans>no e-mail</Trans>}</span>
        <span className="truncate text-caption text-muted-foreground">
          {products ? `${products} · ` : ""}
          {n === 1 ? <Trans>1 conversation</Trans> : <Trans>{n} conversations</Trans>}
        </span>
      </span>
    </div>
  )
}

function PairRow({ pair, onDismiss }: { pair: Pair; onDismiss: () => void }) {
  const { canManage } = useSession()
  const [merging, setMerging] = useState(false)
  const shared = pair.inbox
  return (
    <div data-row className="@container/pair flex flex-col gap-3 px-4 py-3.5 phone:px-3" data-testid="duplicate-pair">
      <div className="grid grid-cols-pair items-center gap-3 @max-md/pair:grid-cols-1">
        <Side c={pair.a} />
        <ArrowLeftRightIcon className="mx-auto size-4 text-faint @max-md/pair:hidden" aria-hidden />
        <Side c={pair.b} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <p className="m-0 me-auto text-caption text-muted-foreground">
          {shared ? <Trans>Same name, both wrote to {shared}.</Trans> : <Trans>Same name.</Trans>}
        </p>
        <Button variant="outline" size="bar" onClick={onDismiss} data-testid="duplicate-dismiss">
          <Trans>Not the same</Trans>
        </Button>
        {canManage && (
          <Button size="bar" onClick={() => setMerging(true)} data-testid="duplicate-merge">
            <Trans>Merge…</Trans>
          </Button>
        )}
      </div>
      {canManage && (
        <MergeContactDialog target={pair.a} initialSource={pair.b} open={merging} onOpenChange={setMerging} />
      )}
    </div>
  )
}

function AddContactForm({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const errorText = useErrorText()
  const create = useCreateContact()
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  return (
    <FormPage
      inline
      title={<Trans>Add contact</Trans>}
      description={<Trans>Someone who has not written yet. You can start a conversation with them next.</Trans>}
      submit={<Trans>Add contact</Trans>}
      ready={!!name.trim() || !!email.trim()}
      busy={create.isPending}
      onCancel={onClose}
      onSubmit={() =>
        create.mutate(
          { name: name.trim() || undefined, emails: email.trim() ? [email.trim()] : undefined },
          {
            onSuccess: (c) => {
              onClose()
              navigate(`/contacts/${c.id}`)
              toast(<Trans>Contact added. Use New conversation to write to them.</Trans>)
            },
            onError: (err) => toast(errorText(err)),
          }
        )
      }
      className="mx-3 mt-3 phone:mx-3"
      testId="add-contact"
    >
      <Field>
        <FieldLabel htmlFor="add-contact-name">
          <Trans>Name</Trans>
        </FieldLabel>
        <Input id="add-contact-name" value={name} autoFocus onChange={(e) => setName(e.target.value)} maxLength={200} />
      </Field>
      <Field>
        <FieldLabel htmlFor="add-contact-email">
          <Trans>E-mail</Trans>
        </FieldLabel>
        <Input id="add-contact-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
    </FormPage>
  )
}

function useViewTabs(complete: boolean, duplicates: number): ViewTab[] {
  const [params] = useSearchParams()
  const names = usePeopleViewNames()
  return PEOPLE_VIEWS.map((v) => {
    const next = new URLSearchParams(params)
    if (v === "all") next.delete("tab")
    else next.set("tab", v)
    const search = next.toString()
    return {
      key: v,
      label: names[v],
      to: { pathname: "/contacts", search: search ? `?${search}` : "" },
      count: v === "duplicates" && complete ? duplicates : undefined,
      testId: v === "all" ? "people-all" : `people-${v}`,
    }
  })
}

export function ContactsPage({ contactId }: { contactId?: string }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const navigate = useNavigate()
  const phone = useIsPhone()
  const [params, setParams] = useSearchParams()
  const view = viewOf(params)
  const names = usePeopleViewNames()
  const inboxes = useInboxes().data
  const { chosen, inboxId, global } = usePeopleScope()
  const q = params.get("q") ?? ""
  const plan = params.get("plan") ?? ""
  const country = params.get("country") ?? ""
  const openOnly = params.get("open") === "1"
  const blockedOnly = params.get("blocked") === "1"
  const undeliverableOnly = params.get("undeliverable") === "1"
  const query = useDebounced(q.trim(), 250)
  const filter: DirectoryFilter = {
    kind: view === "customers" ? "known" : view === "visitors" ? "visitor" : undefined,
    open: openOnly,
  }
  const [display, setDisplay] = useDisplay("contacts", {
    grouping: "none",
    ordering: "created",
    shown: [],
    emptyGroups: false,
  })
  const directory = useContactDirectory(
    query,
    filter,
    inboxId,
    view === "recent" || display.ordering === "last_seen" ? "last_seen" : "created"
  )
  const loaded = useMemo(() => directory.data?.pages.flatMap((p) => p.items) ?? [], [directory.data])
  const plans = useMemo(
    () => [...new Set(loaded.map((c) => attr(c, "plan")).filter((x): x is string => !!x))].sort(),
    [loaded]
  )
  const countries = useMemo(
    () => [...new Set(loaded.map((c) => countryOf(c, i18n.locale)).filter((x): x is string => !!x))].sort(),
    [loaded, i18n.locale]
  )
  const items = useMemo(
    () =>
      loaded.filter(
        (c) =>
          (!plan || attr(c, "plan") === plan) &&
          (!country || countryOf(c, i18n.locale) === country) &&
          (!blockedOnly || c.blocked) &&
          (!undeliverableOnly || c.undeliverable.length > 0)
      ),
    [loaded, plan, country, blockedOnly, undeliverableOnly, i18n.locale]
  )
  const [dismissed, setDismissed] = useState(readDismissed)
  const { everyone, pairs, complete } = useDuplicatePairs(dismissed)
  const [adding, setAdding] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const { wide, open: panel, set: setPanel } = useDetailsPanel(contactId, usePanel())
  const selection = useSelection(
    items.map((c) => c.id),
    `${view}|${query}|${inboxId}|${plan}|${country}|${openOnly}|${blockedOnly}|${undeliverableOnly}`
  )
  const selecting = selection.selecting || selection.count > 0
  const scroller = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const suffix = params.toString() ? `?${params.toString()}` : ""
  const anyFilter = !!(q || chosen || plan || country || openOnly || blockedOnly || undeliverableOnly)
  const viewName = names[view]
  const pair = contactId ? pairs.find((p) => p.a.id === contactId || p.b.id === contactId) : undefined
  const listPath = `/contacts${suffix}`
  const contact = useContact(contactId).data
  const tabs = useViewTabs(complete, pairs.length)
  const duplicatesView = view === "duplicates"
  const linkTo = (id: string) => `/contacts/${id}${suffix}`
  const open = (id: string) => navigate(linkTo(id))
  const openFirst = useCallback((id: string) => navigate(`/contacts/${id}${suffix}`, autoOpen), [navigate, suffix])
  const { openShortcuts } = useShell()
  const browsing = !contactId
  const { cursorId, setCursorId, moveCursor, openCursor, step } = useListCursor(
    items,
    contactId ?? null,
    open,
    !duplicatesView,
    scroller,
    browsing,
    browsing
  )

  const set = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true }
    )
  const clearFilters = () =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const k of FILTERS) next.delete(k)
        return next
      },
      { replace: true }
    )

  const dismiss = (key: string) => {
    const next = [...dismissed, key]
    setDismissed(next)
    try {
      localStorage.setItem(DISMISSED, JSON.stringify(next))
    } catch {
      return
    }
  }

  useHotkeys(
    {
      ...(contactId && phone && selection.count === 0 ? { Escape: () => navigate(listPath) } : {}),
      ...(duplicatesView
        ? {}
        : {
            [SHORTCUTS.search]: () => search.current?.focus(),
            ...(canManage
              ? {
                  [SHORTCUTS.select]: () => {
                    const id = cursorId ?? contactId
                    if (id) selection.toggle(id)
                  },
                }
              : {}),
          }),
    },
    !adding
  )

  const product = inboxes?.find((i) => i.id === chosen)
  const states = [
    { key: "open", on: openOnly, label: t`Has an open conversation` },
    { key: "blocked", on: blockedOnly, label: t`Blocked` },
    { key: "undeliverable", on: undeliverableOnly, label: t`Undeliverable` },
  ]
  const active: ActiveFilter[] = [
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
    ...(plan ? [{ key: "plan", label: t`Plan`, value: plan, onRemove: () => set("plan", "") }] : []),
    ...(country ? [{ key: "country", label: t`Country`, value: country, onRemove: () => set("country", "") }] : []),
    ...states
      .filter((s) => s.on)
      .map((s) => ({ key: s.key, label: t`State`, value: s.label, onRemove: () => set(s.key, "") })),
  ]

  const filterMenu = (
    <div className="flex flex-col gap-2.5" data-testid="contacts-filters">
      {!global && (inboxes?.length ?? 0) > 1 && (
        <FilterField label={<Trans>Product</Trans>}>
          {(id) => (
            <NativeSelect
              id={id}
              size="sm"
              value={chosen}
              onChange={(e) => set("inbox", e.target.value)}
              className="w-36"
              data-testid="contacts-product"
            >
              <NativeSelectOption value="">{t`Every product`}</NativeSelectOption>
              {(inboxes ?? []).map((i) => (
                <NativeSelectOption key={i.id} value={i.id}>
                  {i.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FilterField>
      )}
      {(plans.length > 0 || plan) && (
        <FilterField label={<Trans>Plan</Trans>}>
          {(id) => (
            <NativeSelect
              id={id}
              size="sm"
              value={plan}
              onChange={(e) => set("plan", e.target.value)}
              className="w-36"
              data-testid="contacts-plan"
            >
              <NativeSelectOption value="">{t`Any plan`}</NativeSelectOption>
              {plans.map((x) => (
                <NativeSelectOption key={x} value={x}>
                  {x}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FilterField>
      )}
      {(countries.length > 0 || country) && (
        <FilterField label={<Trans>Country</Trans>}>
          {(id) => (
            <NativeSelect
              id={id}
              size="sm"
              value={country}
              onChange={(e) => set("country", e.target.value)}
              className="w-36"
              data-testid="contacts-country"
            >
              <NativeSelectOption value="">{t`Any country`}</NativeSelectOption>
              {countries.map((x) => (
                <NativeSelectOption key={x} value={x}>
                  {x}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FilterField>
      )}
      {states.map((s) => (
        <FilterField key={s.key} label={s.label}>
          {(id) => (
            <Switch
              id={id}
              checked={s.on}
              onCheckedChange={(on) => set(s.key, on ? "1" : "")}
              data-testid={`contacts-${s.key}`}
            />
          )}
        </FilterField>
      ))}
    </div>
  )

  const header = (
    <>
      <PageHeader
        size="pane"
        title={t`People`}
        filter={
          !duplicatesView && (
            <FilterButton
              look="icon"
              panel="form"
              open={filterOpen}
              onOpenChange={setFilterOpen}
              active={active.length}
              shortcut={contactId ? undefined : "F"}
            >
              {filterMenu}
            </FilterButton>
          )
        }
        display={
          !duplicatesView && (
            <DisplayMenu
              look="icon"
              display={display}
              onChange={setDisplay}
              orderings={[
                { value: "created", label: t`Newest first` },
                { value: "last_seen", label: t`Last seen` },
              ]}
            />
          )
        }
        actions={
          <ListMenu>
            <DropdownMenuItem
              onClick={() => navigate({ pathname: "/contacts", search: "?tab=duplicates" })}
              data-testid="contacts-duplicates"
            >
              <UsersIcon />
              {names.duplicates}
            </DropdownMenuItem>
          </ListMenu>
        }
        primary={{ label: t`Add contact`, onClick: () => setAdding(true), testId: "add-contact-open" }}
        testId="contacts-head"
      />
      <ViewTabs tabs={tabs} current={view} label={t`People`}>
        {!duplicatesView && (
          <InlineSearch
            value={q}
            onChange={(v) => {
              set("q", v)
              setCursorId(null)
            }}
            inputRef={search}
            name="contacts-search"
            placeholder={t`Search name, e-mail or id…`}
            label={t`Search contacts`}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault()
                moveCursor(e.key === "ArrowDown" ? 1 : -1)
              } else if (e.key === "Enter") {
                e.preventDefault()
                openCursor()
              }
            }}
            testId="contacts-search"
          />
        )}
      </ViewTabs>
      {!duplicatesView && <FilterChips filters={active} onClear={clearFilters} />}
    </>
  )

  const duplicates = (
    <div className="flex min-w-0 flex-col" data-testid="duplicates">
      <p className="m-0 px-4 py-3 text-small text-muted-foreground phone:px-3">
        <Trans>
          Merging keeps the left one and moves addresses, ids and conversations into it. Nothing is merged until you
          have seen what changes.
        </Trans>
      </p>
      {everyone.isPending ? (
        <div className="flex flex-col gap-3 px-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : pairs.length === 0 ? (
        <EmptyView title={<Trans>No contacts look alike right now.</Trans>} />
      ) : (
        <ul className="m-0 flex list-none flex-col border-t border-hairline p-0">
          {pairs.map((p) => (
            <li key={p.key} className="border-b border-hairline">
              <PairRow pair={p} onDismiss={() => dismiss(p.key)} />
            </li>
          ))}
        </ul>
      )}
      {everyone.hasNextPage && (
        <div className="px-4 py-3">
          <Button
            variant="outline"
            size="bar"
            onClick={() => void everyone.fetchNextPage()}
            disabled={everyone.isFetchingNextPage}
          >
            <Trans>Look through more contacts</Trans>
          </Button>
        </div>
      )}
    </div>
  )

  const contactList = (
    <nav aria-label={viewName} className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="contacts-list">
      {canManage && (
        <SelectAllRow selection={selection} total={items.length} label={t`Select all`}>
          <Trans>Select all</Trans>
        </SelectAllRow>
      )}
      <div className="flex min-h-0 grow flex-col overflow-y-auto">
        <div ref={scroller} className="flex flex-1 flex-col" data-testid="list">
          <ul className="m-0 flex list-none flex-col p-0" data-testid="list-box" aria-busy={directory.isPending}>
            {directory.isPending ? (
              <ListSkeleton />
            ) : (
              items.map((c) => (
                <ContactRow
                  key={c.id}
                  c={c}
                  to={linkTo(c.id)}
                  current={c.id === contactId}
                  cursor={c.id === cursorId}
                  checked={selection.has(c.id)}
                  selecting={selecting}
                  onToggle={canManage ? (range) => selection.toggle(c.id, range) : undefined}
                />
              ))
            )}
          </ul>
          {directory.error && !directory.data ? (
            <ErrorLine error={directory.error} className="px-4 py-4" />
          ) : (
            !directory.isPending &&
            items.length === 0 && (
              <EmptyView
                look="hero"
                icon={<ContactIcon aria-hidden className="size-6.5 text-faint" />}
                testId="contacts-empty"
                title={
                  query ? (
                    <Trans>No contact matches “{query}”.</Trans>
                  ) : anyFilter || view !== "all" ? (
                    <Trans>No contacts in this view.</Trans>
                  ) : (
                    <Trans>No contacts yet. They appear when someone writes in.</Trans>
                  )
                }
                action={
                  anyFilter && (
                    <Button variant="line" size="bar-tall" onClick={clearFilters} data-testid="contacts-clear">
                      <Trans>Clear filters</Trans>
                    </Button>
                  )
                }
              />
            )
          )}
          <ErrorLine error={directory.data ? directory.error : null} className="px-4 py-2" />
          {directory.hasNextPage && (
            <div className="px-4 py-3">
              <Button
                variant="outline"
                size="bar"
                onClick={() => void directory.fetchNextPage()}
                disabled={directory.isFetchingNextPage}
                data-testid="contacts-more"
              >
                <Trans>Load more</Trans>
              </Button>
            </div>
          )}
        </div>
      </div>
      {canManage && <ContactBulkBar items={items} selection={selection} />}
    </nav>
  )

  const list = (
    <>
      {adding && <AddContactForm onClose={() => setAdding(false)} />}
      {duplicatesView ? duplicates : contactList}
    </>
  )

  const name = contact ? contactName(contact, t`Unnamed contact`) : ""
  const at = contactId ? items.findIndex((c) => c.id === contactId) : -1
  const detailHeader = phone ? undefined : (
    <PreviewBar
      pager={
        !duplicatesView && (
          <ListPager
            variant="compact"
            at={at}
            total={items.length}
            more={!!directory.hasNextPage}
            place={viewName}
            position={at < 0 ? name || t`Contact` : undefined}
            onPrevious={() => step(-1)}
            onNext={() => step(1)}
            previousLabel={t`Previous contact (${SHORTCUTS.previous})`}
            nextLabel={t`Next contact (${SHORTCUTS.next})`}
          />
        )
      }
      onShortcuts={openShortcuts}
      details={{ open: panel, onToggle: () => setPanel(!panel) }}
      testId="detail-header"
    />
  )
  const detail = contactId && (
    <DetailLayout
      key={contactId}
      header={detailHeader}
      panel={
        <PropertiesPanel label={t`Details`} look="ruled" docked={false}>
          <ContactInfo
            id={contactId}
            duplicate={pair ? (pair.a.id === contactId ? pair.b : pair.a) : undefined}
            onNotSame={pair ? () => dismiss(pair.key) : undefined}
          />
        </PropertiesPanel>
      }
      panelOpen={phone || panel}
      onPanelOpenChange={phone ? undefined : setPanel}
      panelLabel={t`Details`}
      sheet={!phone && !wide}
      testId="contact-detail"
    >
      <ContactDetail id={contactId} page={false} />
    </DetailLayout>
  )

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid="contacts-page">
      <ListDetail
        size="queue"
        open={!!contactId}
        back={{ label: viewName, to: listPath }}
        testId="contacts"
        list={
          <>
            {header}
            {list}
          </>
        }
        detail={detail}
        listEmpty={!directory.isPending && items.length === 0}
        first={duplicatesView || directory.isPending ? undefined : items[0]?.id}
        onOpenFirst={openFirst}
        empty={
          <EmptyView
            look="hero"
            className="flex-1"
            icon={<UsersIcon aria-hidden className="size-6.5 text-faint" />}
            title={t`No contact open`}
            text={t`Pick a contact from the list, or move with j and k and open it with Enter.`}
            testId="detail-empty"
          />
        }
      />
    </div>
  )
}
