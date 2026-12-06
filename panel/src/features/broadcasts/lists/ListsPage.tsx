import { Trans, useLingui } from "@lingui/react/macro"
import { ListChecksIcon, PlusIcon } from "lucide-react"
import { lazy, Suspense, useRef, useState } from "react"
import { useNavigate } from "react-router"

import { PlaceTabs } from "@/app/PlaceTabs"
import { Choices } from "@/components/Choices"
import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { Page } from "@/components/Page"
import { PanelDialog } from "@/components/PanelDialog"
import { RowSkeletons } from "@/components/RowSkeletons"
import { ScopeChip } from "@/components/ScopeChip"
import { SearchField } from "@/components/SearchField"
import { Button } from "@/components/ui/button"
import { useLists } from "@/features/broadcasts/listQueries"
import { ListsTable } from "@/features/broadcasts/lists/ListsTable"
import { useNumber } from "@/features/broadcasts/numbers"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { useListCursor } from "@/features/inbox/listCursor"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useAddress } from "@/hooks/use-address"
import type { MailingList } from "@/lib/api"
import { usePageActions } from "@/lib/pageActions"
import { useProductInbox } from "@/lib/products"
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
  const navigate = useNavigate()
  const { canManage } = useSession()
  const inbox = useProductInbox()
  const { params, set } = useAddress()
  const archived = params.get("tab") === "archived"
  const q = params.get("q") ?? ""
  const lists = useLists(inbox, archived)
  const inUse = useLists(inbox, false)
  const [layer, setLayer] = useState<"new" | "import" | null>(params.get("new") ? "new" : null)
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const items = lists.data?.pages.flatMap((p) => p.items) ?? []
  const importable = inUse.data?.pages.flatMap((p) => p.items) ?? []
  const needle = q.trim().toLowerCase()
  const rows = items.filter((l) => !needle || l.name.toLowerCase().includes(needle))
  const to = (id: string, tab = "") => {
    const next = new URLSearchParams(params)
    next.delete("tab")
    if (archived) next.set("from", "archived")
    if (tab) next.set("tab", tab)
    const kept = next.toString()
    return `/broadcasts/lists/${id}${kept ? `?${kept}` : ""}`
  }
  const { cursorId, moveCursor, openCursor } = useListCursor(
    rows,
    null,
    (id) => void navigate(to(id)),
    !layer,
    scroller,
    true,
    true
  )
  const startImport = () =>
    importable.length === 1 ? void navigate(to(importable[0].id, "import")) : setLayer("import")
  const views: ["" | "archived", string][] = [
    ["", t`In use`],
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
  const button = canManage && (
    <Button onClick={() => setLayer("new")} title={`${t`New list`} (c)`}>
      <PlusIcon data-icon="inline-start" />
      <Trans>New list</Trans>
    </Button>
  )
  const blank = !!lists.data && items.length === 0 && !archived && !needle
  return (
    <Page
      title={t`Campaigns`}
      tabs={<PlaceTabs />}
      scroller={scroller}
      actions={
        !blank && (
          <>
            {button}
            {mayImport && <ActionMenu keys={!layer} groups={[[importAction]]} />}
          </>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        {!blank && (
          <SearchField
            input={input}
            label={t`Search lists`}
            value={q}
            onChange={(v) => set({ q: v })}
            onKey={(key) => (key === "Enter" ? openCursor() : moveCursor(key === "ArrowDown" ? 1 : -1))}
          />
        )}
        <Choices label={t`Show`} value={archived ? "archived" : ""} options={views} onChange={(v) => set({ tab: v })} />
        <ScopeChip />
      </div>
      {lists.error && !lists.data ? (
        <ListError error={lists.error} onRetry={() => void lists.refetch()} />
      ) : lists.isPending ? (
        <RowSkeletons />
      ) : rows.length > 0 ? (
        <ListsTable rows={rows} to={to} cursorId={cursorId} archived={archived} />
      ) : needle ? (
        <EmptyPage
          title={<Trans>No list matches “{q}”.</Trans>}
          action={
            <Button variant="outline" onClick={() => set({ q: "" })}>
              <Trans>Clear the search</Trans>
            </Button>
          }
        />
      ) : (
        <EmptyPage
          icon={<ListChecksIcon />}
          title={archived ? <Trans>No archived lists</Trans> : <Trans>No mailing lists yet</Trans>}
          text={
            blank && !canManage && <Trans>Owners and admins create lists, add subscribers and send broadcasts.</Trans>
          }
          action={blank && button}
        />
      )}
      <MoreButton query={lists} />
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
