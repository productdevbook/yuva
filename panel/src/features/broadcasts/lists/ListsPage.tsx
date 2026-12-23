import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon, TriangleAlertIcon } from "lucide-react"
import { Suspense, useRef, useState } from "react"
import { Link, useRouter } from "@hamur/adapter-react"

import { ListChip, ListEmpty, ListFrame, ListSearch, ListTable, ListTabs, ListTools } from "@/components/List"
import { ListChips, ListFilterButton, ListPager, usePager } from "@/components/ListControls"
import { ListError } from "@/components/ListError"
import { Page } from "@/components/Page"
import { PanelDialog } from "@/components/PanelDialog"
import { ScopeChip } from "@/components/ScopeChip"
import { Button } from "@/components/ui/button"
import { Box } from "@/features/broadcasts/Box"
import { SENDERS } from "@/features/broadcasts/CampaignNav"
import { LinkButton } from "@/components/LinkButton"
import { ListsMonth } from "@/features/broadcasts/lists/ListsMonth"
import { useScoped } from "@/features/broadcasts/useScoped"
import { useSort } from "@/features/broadcasts/useSort"
import { useLists } from "@/features/broadcasts/listQueries"
import { ListsTable } from "@/features/broadcasts/lists/ListsTable"
import { useNumber } from "@/features/broadcasts/numbers"
import { useListCursor } from "@/features/inbox/listCursor"
import { useAddress } from "@/hooks/use-address"
import type { MailingList } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { usePageActions } from "@/lib/pageActions"
import { productOf, useProductInbox, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"

const NewListDialog = lazy(() =>
  import("@/features/broadcasts/lists/NewListDialog").then((m) => ({ default: m.NewListDialog }))
)

function PickList({
  lists,
  onPick,
  onClose,
}: {
  lists: MailingList[]
  onPick: (id: string) => void
  onClose: () => void
}) {
  const num = useNumber()
  return (
    <PanelDialog
      title={<Trans>Import CSV</Trans>}
      description={<Trans>Pick the list the people join.</Trans>}
      onClose={onClose}
    >
      <ul className="-m-1 flex max-h-96 flex-col gap-2 overflow-y-auto p-1">
        {lists.map((l) => (
          <li key={l.id}>
            <Button variant="outline" className="w-full justify-between" onClick={() => onPick(l.id)}>
              <span className="truncate" dir="auto">
                {l.name}
              </span>
              <span className="text-muted-foreground tabular-nums">{num(l.counts.subscribed)}</span>
            </Button>
          </li>
        ))}
      </ul>
    </PanelDialog>
  )
}

export function ListsPage() {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const { canManage } = useSession()
  const inbox = useProductInbox()
  const products = useProducts() ?? []
  const { params, set } = useAddress()
  const tab = (["status", "archived"] as const).find((v) => v === params.get("tab")) ?? "lists"
  const archived = tab === "archived"
  const q = params.get("q") ?? ""
  const kept = (params.get("products") ?? "").split(",").filter(Boolean)
  const at = useScoped()
  const num = useNumber()
  const lists = useLists(inbox, archived, tab === "status" ? "status" : "list")
  const inUse = useLists(inbox, false)
  const statusLists = useLists(inbox, false, "status")
  const [layer, setLayer] = useState<"new" | "import" | null>(params.get("new") ? "new" : null)
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const items = lists.data?.pages.flatMap((p) => p.items) ?? []
  const importable = inUse.data?.pages.flatMap((p) => p.items) ?? []
  const stuck =
    importable.find((l) => !l.sender_ready && l.counts.pending > 0) ?? importable.find((l) => !l.sender_ready)
  const needle = q.trim().toLowerCase()
  const productId = (l: MailingList) => productOf(products, l.inbox_id)?.id ?? ""
  const sort = useSort(
    items.filter(
      (l) =>
        (!needle || l.name.toLowerCase().includes(needle) || l.description.toLowerCase().includes(needle)) &&
        (!kept.length || kept.includes(productId(l)))
    ),
    {
      name: { by: (l) => l.name.toLocaleLowerCase() },
      subscribed: { by: (l) => l.counts.subscribed, desc: true },
    }
  )
  const rows = sort.rows
  const total = rows.reduce((n, l) => n + l.counts.subscribed, 0)
  const pager = usePager(rows, {
    size: 25,
    more: !!lists.hasNextPage,
    loadMore: () => void lists.fetchNextPage(),
    scope: `${tab}|${inbox}|${q}|${kept}|${sort.key}`,
  })
  const to = (id: string, open = "") => {
    const next = new URLSearchParams(params)
    next.delete("tab")
    if (tab !== "lists") next.set("from", tab)
    if (open) next.set("tab", open)
    const kept = next.toString()
    return `/broadcasts/lists/${id}${kept ? `?${kept}` : ""}`
  }
  const { cursorId, moveCursor, openCursor } = useListCursor(
    pager.rows,
    null,
    (id) => void navigate(to(id)),
    !layer,
    scroller,
    true,
    true
  )
  const startImport = () =>
    importable.length === 1 ? void navigate(to(importable[0].id, "import")) : setLayer("import")
  const views: ["" | "status" | "archived", string][] = [
    ["", t`Broadcasts`],
    ["status", t`Status page subscribers`],
    ["archived", t`Archived`],
  ]
  const importAction = { id: "lists-import", label: t`Import CSV`, keys: "i", run: startImport }
  const mayImport = canManage && importable.length > 0
  usePageActions(
    {
      title: t`Lists`,
      actions: [
        { id: "lists-search", label: t`Search lists`, run: () => input.current?.focus() },
        ...(canManage ? [{ id: "lists-new", label: t`New list`, keys: "c", run: () => setLayer("new") }] : []),
        ...(mayImport ? [importAction] : []),
        ...views.map(([v, label], i) => ({
          id: `lists-view-${v || "use"}`,
          label,
          keys: String(i + 1),
          run: () => set({ tab: v }),
        })),
      ],
    },
    !layer
  )
  const filtered = !!needle || kept.length > 0
  const clear = () => set({ q: "", products: "" })
  const subscribers = num(total)
  return (
    <Page
      title={t`Lists`}
      note={t`People who get your broadcasts and the consent they gave.`}
      scroller={scroller}
      menu={[
        ...(mayImport ? [{ label: t`Import CSV`, onSelect: startImport }] : []),
        { label: t`Archived lists`, onSelect: () => set({ tab: "archived" }) },
      ]}
      actions={
        canManage && (
          <Button onClick={() => setLayer("new")} title={`${t`New list`} (c)`}>
            <PlusIcon data-icon="inline-start" />
            <Trans>New list</Trans>
          </Button>
        )
      }
    >
      {lists.error && !lists.data ? (
        <ListError error={lists.error} onRetry={() => void lists.refetch()} />
      ) : (
        <ListFrame>
          <ListTabs
            label={t`Show`}
            current={archived ? "archived" : tab === "status" ? "status" : ""}
            tabs={views
              .filter(([v]) => v !== "archived" || archived)
              .map(([v, name]) => ({
                key: v,
                label: name,
                count:
                  v === "archived"
                    ? items.length
                    : (v === "status" ? statusLists : inUse).data?.pages.flatMap((p) => p.items).length,
                onPick: () => set({ tab: v }),
              }))}
          />
          <ListTools>
            <ListSearch
              input={input}
              label={t`Search lists`}
              placeholder={t`List name`}
              value={q}
              onChange={(v) => set({ q: v })}
              onKey={(key) => (key === "Enter" ? openCursor() : moveCursor(key === "ArrowDown" ? 1 : -1))}
            />
            <ListFilterButton
              groups={
                products.length > 1 && !inbox
                  ? [
                      {
                        key: "products",
                        label: t`Product`,
                        options: products.map((p) => ({
                          value: p.id,
                          label: p.inbox.name,
                          count: items.filter((l) => productId(l) === p.id).length,
                        })),
                      },
                    ]
                  : []
              }
              value={{ products: kept }}
              onChange={(v) => set({ products: (v.products ?? []).join(",") })}
            />
            <ScopeChip />
          </ListTools>
          {filtered && (
            <ListChips found={plural(rows.length, { one: "# list", other: "# lists" })} onClear={clear}>
              {kept.map((id) => {
                const name = products.find((p) => p.id === id)?.inbox.name ?? id
                return (
                  <ListChip
                    key={id}
                    label={t`Remove ${name}`}
                    onRemove={() => set({ products: kept.filter((k) => k !== id).join(",") })}
                  >
                    {t`Product`}: {name}
                  </ListChip>
                )
              })}
            </ListChips>
          )}
          {lists.isPending ? (
            <ListTable label={t`Lists`} columns={[]} rows={[]} rowKey={String} loading />
          ) : rows.length > 0 ? (
            <ListsTable rows={pager.rows} to={to} cursorId={cursorId} archived={archived} sort={sort.column} />
          ) : filtered ? (
            <ListEmpty
              title={<Trans>No list matches this filter</Trans>}
              text={<Trans>Shorten the search or remove a filter.</Trans>}
              action={
                <Button variant="outline" onClick={clear}>
                  <Trans>Clear the filters</Trans>
                </Button>
              }
            />
          ) : archived ? (
            <ListEmpty title={<Trans>No archived lists</Trans>} />
          ) : (
            <ListEmpty
              title={<Trans>No list yet</Trans>}
              text={
                canManage ? (
                  <Trans>Open a list, put the subscription form on your site or import the addresses you have.</Trans>
                ) : (
                  <Trans>Owners and admins create lists, add subscribers and send broadcasts.</Trans>
                )
              }
            />
          )}
          {!lists.isPending && (
            <ListPager
              pager={pager}
              count={(n) => (
                <>
                  {plural(n, { one: "# list", other: "# lists" })}
                  {!archived && total > 0 && (
                    <span className="ms-4 text-[13px]">
                      <Trans>{subscribers} subscribers in all lists</Trans>
                    </span>
                  )}
                </>
              )}
            />
          )}
        </ListFrame>
      )}
      {tab === "lists" && importable.length > 0 && <ListsMonth lists={importable} />}
      {stuck && canManage && (
        <Box
          tone="warn"
          className="bg-warn/5"
          foot={
            <>
              <span className="me-auto">
                <Trans>Unconfirmed subscriptions are deleted after 30 days.</Trans>
              </span>
              <LinkButton to={to(stuck.id, "settings")}>
                <Trans>Pick a sender</Trans>
              </LinkButton>
            </>
          }
        >
          <div className="flex items-start gap-3 p-4 text-sm">
            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warn" />
            <p className="flex flex-col gap-1">
              <span className="font-medium">
                <Trans>{stuck.name} cannot send confirmation e-mails</Trans>
              </span>
              <span className="text-muted-foreground">
                <Trans>
                  It has no e-mail channel that can send, so people who sign up on a form wait unconfirmed and nobody
                  gets a welcome mail.
                </Trans>{" "}
                <Link to={at(SENDERS)} className="underline underline-offset-4">
                  <Trans>Senders</Trans>
                </Link>
              </span>
            </p>
          </div>
        </Box>
      )}
      {layer === "new" && (
        <Suspense fallback={null}>
          <NewListDialog
            onClose={() => {
              setLayer(null)
              if (params.get("new")) set({ new: "" })
            }}
          />
        </Suspense>
      )}
      {layer === "import" && (
        <PickList lists={importable} onPick={(id) => void navigate(to(id, "import"))} onClose={() => setLayer(null)} />
      )}
    </Page>
  )
}
