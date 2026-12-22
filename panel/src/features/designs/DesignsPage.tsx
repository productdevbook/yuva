import "@/features/designs/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { PaletteIcon, PlusIcon } from "lucide-react"
import { useRef } from "react"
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
  const all = (designs.data?.pages.flatMap((p) => p.items) ?? []).filter((d) => !archived || d.archived_at)
  const rows = talk ? all.filter((d) => d.for_conversations) : all
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const gallery = scoped("/broadcasts/designs/new", product)
  const open = (id: string) => void navigate(`${designLink(id)}${search}`)
  const { cursorId, moveCursor, openCursor } = useListCursor(rows, null, open, true, scroller, true, true)
  const selection = useSelection(archived ? [] : rows.map((d) => d.id), `${inbox}|${query}|${archived}|${talk}`)
  const tab = archived ? "archived" : talk ? "conversations" : "used"
  usePageActions({
    title: t`Designs`,
    actions: [
      { id: "designs-search", label: t`Search designs`, run: () => input.current?.focus() },
      { id: "designs-new", label: t`New design`, keys: "c", run: () => void navigate(gallery) },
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
        <LinkButton to={gallery}>
          <PlusIcon data-icon="inline-start" />
          <Trans>New design</Trans>
        </LinkButton>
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
                count: tab === "used" && designs.data ? rows.length : undefined,
                onPick: () => set({ archived: "", for: "" }),
              },
              {
                key: "conversations",
                label: t`In conversations`,
                count: tab === "conversations" && designs.data ? rows.length : undefined,
                onPick: () => set({ archived: "", for: "conversations" }),
              },
              {
                key: "archived",
                label: t`Archived`,
                count: tab === "archived" && designs.data ? rows.length : undefined,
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
            <ListEmpty title={<Trans>No designs match.</Trans>} />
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
