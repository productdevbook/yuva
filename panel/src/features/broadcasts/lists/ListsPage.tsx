import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { FileUpIcon, ListChecksIcon, PlusIcon, TriangleAlertIcon } from "lucide-react"
import { Suspense, useRef, useState } from "react"
import { Link, useRouter } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ListEmpty, ListFoot, ListFrame, ListSearch, ListTable, ListTabs, ListTools } from "@/components/List"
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
import { useLists } from "@/features/broadcasts/listQueries"
import { ListsTable } from "@/features/broadcasts/lists/ListsTable"
import { useNumber } from "@/features/broadcasts/numbers"
import { useListCursor } from "@/features/inbox/listCursor"
import { useAddress } from "@/hooks/use-address"
import type { MailingList } from "@/lib/api"
import { lazy } from "@/lib/lazy"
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
  const { navigate } = useRouter()
  const { canManage } = useSession()
  const inbox = useProductInbox()
  const { params, set } = useAddress()
  const archived = params.get("tab") === "archived"
  const q = params.get("q") ?? ""
  const at = useScoped()
  const num = useNumber()
  const lists = useLists(inbox, archived)
  const inUse = useLists(inbox, false)
  const stored = useLists(inbox, true)
  const [layer, setLayer] = useState<"new" | "import" | null>(params.get("new") ? "new" : null)
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const items = lists.data?.pages.flatMap((p) => p.items) ?? []
  const importable = inUse.data?.pages.flatMap((p) => p.items) ?? []
  const archivedCount = stored.data?.pages.flatMap((p) => p.items).length
  const total = importable.reduce((n, l) => n + l.counts.subscribed, 0)
  const stuck =
    importable.find((l) => !l.sender_ready && l.counts.pending > 0) ?? importable.find((l) => !l.sender_ready)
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
  const subscribers = num(total)
  const blank = !!lists.data && items.length === 0 && !archived && !needle
  const shown = num(rows.length)
  return (
    <Page
      title={t`Lists`}
      note={t`People who get your broadcasts and the consent they gave.`}
      scroller={scroller}
      actions={
        !blank && (
          <>
            {mayImport && (
              <Button variant="outline" className="max-sm:hidden" onClick={startImport} title={`${t`Import CSV`} (i)`}>
                <FileUpIcon data-icon="inline-start" />
                <Trans>Import CSV</Trans>
              </Button>
            )}
            {button}
          </>
        )
      }
    >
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
      {lists.error && !lists.data ? (
        <ListError error={lists.error} onRetry={() => void lists.refetch()} />
      ) : blank ? (
        <EmptyPage
          icon={<ListChecksIcon />}
          title={<Trans>No mailing lists yet</Trans>}
          text={!canManage && <Trans>Owners and admins create lists, add subscribers and send broadcasts.</Trans>}
          action={button}
        />
      ) : (
        <ListFrame>
          <ListTabs
            label={t`Show`}
            current={archived ? "archived" : ""}
            tabs={views.map(([v, name]) => ({
              key: v,
              label: name,
              count: v ? archivedCount : inUse.data ? importable.length : undefined,
              onPick: () => set({ tab: v }),
            }))}
          />
          <ListTools>
            <ListSearch
              input={input}
              label={t`Search lists`}
              value={q}
              onChange={(v) => set({ q: v })}
              onKey={(key) => (key === "Enter" ? openCursor() : moveCursor(key === "ArrowDown" ? 1 : -1))}
            />
            <ScopeChip />
          </ListTools>
          {lists.isPending ? (
            <ListTable label={t`Lists`} columns={[]} rows={[]} rowKey={String} loading />
          ) : rows.length > 0 ? (
            <ListsTable rows={rows} to={to} cursorId={cursorId} archived={archived} />
          ) : needle ? (
            <ListEmpty
              title={<Trans>No list matches “{q}”.</Trans>}
              action={
                <Button variant="outline" onClick={() => set({ q: "" })}>
                  <Trans>Clear the search</Trans>
                </Button>
              }
            />
          ) : (
            <ListEmpty title={<Trans>No archived lists</Trans>} />
          )}
          {rows.length > 0 && (
            <ListFoot
              range={
                <>
                  {lists.hasNextPage ? (
                    <Trans>First {shown} shown</Trans>
                  ) : (
                    plural(rows.length, { one: "# list", other: "# lists" })
                  )}
                  {!archived && total > 0 && (
                    <span className="ms-4 text-[13px]">
                      <Trans>{subscribers} subscribers in all lists</Trans>
                    </span>
                  )}
                </>
              }
              page={
                lists.hasNextPage && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={lists.isFetchingNextPage}
                    onClick={() => void lists.fetchNextPage()}
                  >
                    <Trans>Show more</Trans>
                  </Button>
                )
              }
            />
          )}
        </ListFrame>
      )}
      {!archived && !blank && <ListsMonth lists={importable} />}
      <p className="text-center text-sm text-muted-foreground">
        <Trans>The e-mail subscribers of status pages are not listed here; manage them on each status page.</Trans>
      </p>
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
