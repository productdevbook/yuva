import { Trans, useLingui } from "@lingui/react/macro"
import { ListIcon, PlusIcon } from "lucide-react"
import { Suspense, useRef, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import { ListChip, ListEmpty, ListFrame, ListSearch, ListTable, ListTabs, ListTools } from "@/components/List"
import {
  ListChips,
  ListColumnsButton,
  ListFilterButton,
  ListPager,
  useHiddenColumns,
  usePager,
  type FilterGroup,
} from "@/components/ListControls"
import { ListError } from "@/components/ListError"
import { Page } from "@/components/Page"
import { ScopeChip } from "@/components/ScopeChip"
import { Button } from "@/components/ui/button"
import { useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { BroadcastTable, type Figure } from "@/features/broadcasts/BroadcastTable"
import { DeleteBroadcasts } from "@/features/broadcasts/DeleteBroadcasts"
import { broadcastLink } from "@/features/broadcasts/link"
import { deletable, useStateName } from "@/features/broadcasts/state"
import { StatusNotice } from "@/features/broadcasts/StatusNotice"
import { useDuplication, useMayCreate } from "@/features/broadcasts/useDuplication"
import { useScoped } from "@/features/broadcasts/useScoped"
import { useSort, type Sorters } from "@/features/broadcasts/useSort"
import { useListCursor } from "@/features/inbox/listCursor"
import { useAddress } from "@/hooks/use-address"
import { useSelection } from "@/hooks/use-selection"
import type { Broadcast, BroadcastKind } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { usePageActions } from "@/lib/pageActions"
import { productOf, useProductInbox, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"

const NewBroadcastDialog = lazy(() =>
  import("@/features/broadcasts/NewBroadcastDialog").then((m) => ({ default: m.NewBroadcastDialog }))
)

function listed(value: string | null) {
  return (value ?? "").split(",").filter(Boolean)
}

export function BroadcastListPage<V extends string>({
  kind,
  label,
  head,
  create,
  search,
  empty,
  emptyText,
  views,
  matches,
  about,
  figures,
  sorts,
  optional = [],
  intro,
  unit,
  below,
}: {
  kind: BroadcastKind
  label: string
  head: string
  create: string
  search: string
  empty: { icon: React.ReactNode; title: React.ReactNode }
  emptyText: React.ReactNode
  views: [value: V, label: string][]
  matches: (view: V, b: Broadcast) => boolean
  about: React.ComponentType<{ b: Broadcast }>
  figures: Figure[]
  sorts: Sorters<Broadcast>
  optional?: string[]
  intro?: string
  unit: (n: number) => string
  below?: (items: Broadcast[]) => React.ReactNode
}) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const stateName = useStateName()
  const at = useScoped()
  const { canManage } = useSession()
  const inbox = useProductInbox()
  const products = useProducts() ?? []
  const { params, set } = useAddress()
  const [creating, setCreating] = useState(false)
  const [hidden, setHidden] = useHiddenColumns(`broadcasts-${kind}`, optional)
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const broadcasts = useBroadcasts(inbox, undefined, kind)
  const items = broadcasts.data?.pages.flatMap((p) => p.items) ?? []
  const q = params.get("q") ?? ""
  const needle = q.trim().toLowerCase()
  const states = listed(params.get("state"))
  const kept = listed(params.get("products"))
  const view = views.find(([v]) => v === params.get("tab"))?.[0] ?? views[0][0]
  const productId = (b: Broadcast) => productOf(products, b.inbox_id)?.id ?? ""
  const inTab = items.filter((b) => matches(view, b))
  const sort = useSort(
    inTab.filter(
      (b) =>
        (!states.length || states.includes(b.state)) &&
        (!kept.length || kept.includes(productId(b))) &&
        (!needle || b.name.toLowerCase().includes(needle) || b.subject.toLowerCase().includes(needle))
    ),
    sorts
  )
  const rows = sort.rows
  const pager = usePager(rows, {
    size: 25,
    more: !!broadcasts.hasNextPage,
    loadMore: () => void broadcasts.fetchNextPage(),
    scope: `${view}|${inbox}|${q}|${states}|${kept}|${sort.key}`,
  })
  const to = (b: Pick<Broadcast, "id">) => {
    const next = new URLSearchParams(params)
    next.delete("tab")
    if (view !== views[0][0]) next.set("from", view)
    const kept = next.toString()
    return `${broadcastLink(b.id)}${kept ? `?${kept}` : ""}`
  }
  const open = (id: string) => void navigate(to({ id }))
  const { cursorId, moveCursor, openCursor } = useListCursor(pager.rows, null, open, !creating, scroller, true, true)
  const selection = useSelection(
    canManage ? rows.filter(deletable).map((b) => b.id) : [],
    `${view}|${inbox}|${q}|${states}|${kept}`
  )
  const mayCreate = useMayCreate()
  const duplicate = useDuplication(rows.find((b) => b.id === cursorId))
  const filtered = !!needle || states.length > 0 || kept.length > 0
  const clear = () => set({ q: "", state: "", products: "" })
  const toggle = (key: string, now: string[], value: string) =>
    set({ [key]: (now.includes(value) ? now.filter((v) => v !== value) : [...now, value]).join(",") })
  const countIn = (test: (b: Broadcast) => boolean) => inTab.filter(test).length
  const groups: FilterGroup[] = [
    ...(products.length > 1 && !inbox
      ? [
          {
            key: "products",
            label: t`Product`,
            options: products.map((p) => ({
              value: p.id,
              label: p.inbox.name,
              count: countIn((b) => productId(b) === p.id),
            })),
          },
        ]
      : []),
    {
      key: "state",
      label: t`Status`,
      options: [...new Set(inTab.map((b) => b.state))].map((s) => ({
        value: s,
        label: stateName({ state: s, kind }),
        count: countIn((b) => b.state === s),
      })),
    },
  ].filter((g) => g.options.length > 1 || (params.get(g.key) ?? "") !== "")
  usePageActions({
    title: label,
    actions: [
      { id: "broadcasts-search", label: search, run: () => input.current?.focus() },
      ...(mayCreate ? [{ id: "broadcasts-new", label: create, keys: "c", run: () => setCreating(true) }] : []),
      ...(canManage
        ? [
            {
              id: "broadcasts-select",
              label: t`Select the row under the cursor`,
              keys: SHORTCUTS.select,
              run: () => {
                const b = rows.find((x) => x.id === cursorId)
                if (b && deletable(b)) selection.toggle(b.id)
              },
            },
          ]
        : []),
      ...duplicate,
      ...views.map(([v, name], i) => ({
        id: `broadcasts-view-${v}`,
        label: name,
        keys: String(i + 1),
        run: () => set({ tab: i === 0 ? "" : v }),
      })),
    ],
  })
  const button = mayCreate && (
    <Button onClick={() => setCreating(true)} title={`${create} (c)`}>
      <PlusIcon data-icon="inline-start" />
      {create}
    </Button>
  )
  const blank = !!broadcasts.data && items.length === 0
  const shownColumns = figures
    .filter((f) => optional.includes(f.key))
    .map((f) => ({ key: f.key, label: String(f.head) }))
  return (
    <Page
      title={label}
      note={intro}
      scroller={scroller}
      menu={
        kind === "once"
          ? [
              { label: t`Deliverability`, onSelect: () => void navigate(at("/broadcasts/deliverability")) },
              { label: t`Senders`, onSelect: () => void navigate(at("/broadcasts/senders")) },
            ]
          : undefined
      }
      actions={
        !blank && (
          <>
            {kind === "once" && (
              <LinkButton variant="outline" to={at("/broadcasts/lists")} className="max-sm:hidden">
                <ListIcon data-icon="inline-start" />
                <Trans>Lists</Trans>
              </LinkButton>
            )}
            {button}
          </>
        )
      }
    >
      <StatusNotice />
      {broadcasts.error && !broadcasts.data ? (
        <ListError error={broadcasts.error} onRetry={() => void broadcasts.refetch()} />
      ) : blank ? (
        <EmptyPage {...empty} action={button} />
      ) : (
        <ListFrame>
          <ListTabs
            label={t`Show`}
            current={view}
            tabs={views.map(([v, name]) => ({
              key: v,
              label: name,
              count: broadcasts.data ? items.filter((b) => matches(v, b)).length : undefined,
              onPick: () => set({ tab: v === views[0][0] ? "" : v, state: "" }),
            }))}
          />
          <ListTools>
            <ListSearch
              input={input}
              label={search}
              value={q}
              onChange={(v) => set({ q: v })}
              onKey={(key) => (key === "Enter" ? openCursor() : moveCursor(key === "ArrowDown" ? 1 : -1))}
            />
            <ListFilterButton
              groups={groups}
              value={{ products: kept, state: states }}
              onChange={(v) => set({ products: (v.products ?? []).join(","), state: (v.state ?? []).join(",") })}
            />
            <ListColumnsButton columns={shownColumns} hidden={hidden} onChange={setHidden} />
            <ScopeChip />
          </ListTools>
          {filtered && (
            <ListChips found={unit(rows.length)} onClear={clear}>
              {kept.map((id) => {
                const name = products.find((p) => p.id === id)?.inbox.name ?? id
                return (
                  <ListChip key={id} label={t`Remove ${name}`} onRemove={() => toggle("products", kept, id)}>
                    {t`Product`}: {name}
                  </ListChip>
                )
              })}
              {states.map((s) => {
                const name = stateName({ state: s as Broadcast["state"], kind })
                return (
                  <ListChip key={s} label={t`Remove ${name}`} onRemove={() => toggle("state", states, s)}>
                    {t`Status`}: {name}
                  </ListChip>
                )
              })}
            </ListChips>
          )}
          {broadcasts.isPending ? (
            <ListTable label={label} columns={[]} rows={[]} rowKey={String} loading />
          ) : rows.length > 0 ? (
            <BroadcastTable
              label={label}
              head={head}
              rows={pager.rows}
              about={about}
              figures={figures}
              sort={sort.column}
              hidden={hidden}
              to={to}
              cursorId={cursorId}
              selection={canManage ? selection : undefined}
              bulk={canManage && <DeleteBroadcasts items={rows} selection={selection} />}
            />
          ) : filtered ? (
            <ListEmpty
              title={<Trans>No broadcast matches this filter</Trans>}
              text={<Trans>Shorten the search or remove a filter.</Trans>}
              action={
                <Button variant="outline" onClick={clear}>
                  <Trans>Clear the filters</Trans>
                </Button>
              }
            />
          ) : (
            <ListEmpty title={<Trans>No broadcasts in this tab</Trans>} text={emptyText} />
          )}
          {!broadcasts.isPending && <ListPager pager={pager} count={unit} />}
        </ListFrame>
      )}
      {!blank && below?.(items)}
      {creating && (
        <Suspense fallback={null}>
          <NewBroadcastDialog triggered={kind === "triggered"} onClose={() => setCreating(false)} />
        </Suspense>
      )}
    </Page>
  )
}
