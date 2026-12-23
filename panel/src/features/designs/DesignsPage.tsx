import "@/features/designs/i18n"

import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { PaletteIcon, PlusIcon } from "lucide-react"
import { useRef, useState } from "react"
import { Navigate, useRouter } from "@hamur/adapter-react"

import { scoped } from "@/app/places"
import { EmptyPage } from "@/components/EmptyPage"
import { ListEmpty, ListFoot, ListFrame, ListSearch, ListTabs, ListTools } from "@/components/List"
import { ListError } from "@/components/ListError"
import { LinkButton } from "@/components/LinkButton"
import { Page } from "@/components/Page"
import { ScopeChip } from "@/components/ScopeChip"
import { Button } from "@/components/ui/button"
import { ArchiveDesigns } from "@/features/designs/ArchiveDesigns"
import { DesignGrid, DesignGridSkeleton } from "@/features/designs/DesignGrid"
import { StartDialog } from "@/features/designs/StartDialog"
import { designLink, useDesigns } from "@/features/designs/designQueries"
import { useListCursor } from "@/features/inbox/listCursor"
import { useAddress } from "@/hooks/use-address"
import { useDebounced } from "@/hooks/use-debounced"
import { useQueryString } from "@/hooks/use-query"
import { useSelection } from "@/hooks/use-selection"
import { usePageActions } from "@/lib/pageActions"
import { useProduct, useProductInbox } from "@/lib/products"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"

function DesignList() {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const search = useQueryString()
  const { params, set } = useAddress()
  const inbox = useProductInbox()
  const product = useProduct().id
  const archived = params.get("archived") === "true"
  const talk = !archived && params.get("for") === "conversations"
  const q = params.get("q") ?? ""
  const query = useDebounced(q.trim(), 250)
  const designs = useDesigns(inbox, query, archived)
  const other = useDesigns(inbox, query, !archived)
  const itemsOf = (q: typeof designs, arch: boolean) =>
    q.data && !q.hasNextPage ? q.data.pages.flatMap((p) => p.items).filter((d) => !arch || d.archived_at) : undefined
  const all = (designs.data?.pages.flatMap((p) => p.items) ?? []).filter((d) => !archived || d.archived_at)
  const rows = talk ? all.filter((d) => d.for_conversations) : all
  const found = rows.length
  const live = itemsOf(archived ? other : designs, false)
  const gone = itemsOf(archived ? designs : other, true)
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const gallery = scoped("/broadcasts/designs/new", product)
  const open = (id: string) => void navigate(`${designLink(id)}${search}`)
  const { cursorId, moveCursor, openCursor } = useListCursor(rows, null, open, true, scroller, true, true)
  const selection = useSelection(archived ? [] : rows.map((d) => d.id), `${inbox}|${query}|${archived}|${talk}`)
  const tab = archived ? "archived" : talk ? "conversations" : "used"
  const [starting, setStarting] = useState(false)
  usePageActions({
    title: t`Designs`,
    actions: [
      { id: "designs-search", label: t`Search designs`, run: () => input.current?.focus() },
      { id: "designs-new", label: t`New design`, keys: "c", run: () => setStarting(true) },
      {
        id: "designs-archived",
        label: t`Show archived`,
        keys: "a",
        run: () => set({ archived: archived ? "" : "true" }),
      },
      {
        id: "designs-select",
        label: t`Select the design under the cursor`,
        keys: SHORTCUTS.select,
        run: () => cursorId && !archived && selection.toggle(cursorId),
      },
    ],
  })
  return (
    <Page
      title={t`Designs`}
      note={t`How broadcasts and replies look in e-mail. Owners and admins edit them.`}
      scroller={scroller}
      actions={
        <Button onClick={() => setStarting(true)}>
          <PlusIcon data-icon="inline-start" />
          <Trans>New design</Trans>
        </Button>
      }
    >
      {designs.error && !designs.data ? (
        <ListError error={designs.error} onRetry={() => void designs.refetch()} />
      ) : !designs.isPending && rows.length === 0 && !query && tab === "used" ? (
        <EmptyPage
          icon={<PaletteIcon />}
          title={<Trans>No designs yet</Trans>}
          action={
            <LinkButton variant="outline" to={gallery}>
              <Trans>Browse the gallery</Trans>
            </LinkButton>
          }
        />
      ) : (
        <ListFrame>
          <ListTabs
            label={t`Show`}
            current={tab}
            tabs={[
              {
                key: "used",
                label: t`In use`,
                count: live?.length,
                onPick: () => set({ archived: "", for: "" }),
              },
              {
                key: "conversations",
                label: t`In conversations`,
                count: live?.filter((d) => d.for_conversations).length,
                onPick: () => set({ archived: "", for: "conversations" }),
              },
              {
                key: "archived",
                label: t`Archived`,
                count: gone?.length,
                onPick: () => set({ archived: "true", for: "" }),
              },
            ]}
          />
          <ListTools>
            <ListSearch
              input={input}
              label={t`Search designs`}
              value={q}
              onChange={(next) => set({ q: next })}
              onKey={(key) => (key === "Enter" ? openCursor() : moveCursor(key === "ArrowDown" ? 1 : -1))}
            />
            {designs.data && !designs.hasNextPage && (
              <span className="text-[13px] text-ink-quiet tabular-nums">
                {plural(found, { one: "# design", other: "# designs" })}
              </span>
            )}
            <ScopeChip />
          </ListTools>
          {selection.count > 0 && <ArchiveDesigns designs={rows} selection={selection} />}
          {designs.isPending ? (
            <div className="p-4">
              <DesignGridSkeleton />
            </div>
          ) : rows.length > 0 ? (
            <div className="p-4">
              <DesignGrid
                rows={rows}
                cursorId={cursorId}
                selection={archived ? undefined : selection}
                search={search}
              />
            </div>
          ) : (
            <ListEmpty
              title={query ? <Trans>No design matches this search</Trans> : <Trans>No designs match.</Trans>}
              text={query ? <Trans>Try another name.</Trans> : undefined}
            />
          )}
          {designs.hasNextPage && (
            <ListFoot
              range=""
              page={
                <Button
                  variant="outline"
                  size="sm"
                  disabled={designs.isFetchingNextPage}
                  onClick={() => void designs.fetchNextPage()}
                >
                  <Trans>Show more</Trans>
                </Button>
              }
            />
          )}
        </ListFrame>
      )}
      {starting && <StartDialog gallery={gallery} onClose={() => setStarting(false)} />}
    </Page>
  )
}

export function DesignsPage() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const search = useQueryString()
  if (new URLSearchParams(search).has("template")) return <Navigate to={`/broadcasts/designs/new${search}`} replace />
  if (canManage) return <DesignList />
  return (
    <Page title={t`Designs`}>
      <EmptyPage
        icon={<PaletteIcon />}
        title={<Trans>E-mail designs</Trans>}
        text={<Trans>Owners and admins make e-mail designs and send broadcasts.</Trans>}
      />
    </Page>
  )
}
