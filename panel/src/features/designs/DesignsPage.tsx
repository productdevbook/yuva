import "@/features/designs/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { PaletteIcon, PlusIcon } from "lucide-react"
import { useRef } from "react"
import { Navigate, useLocation, useNavigate } from "react-router"

import { scoped } from "@/app/places"
import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { LinkButton } from "@/components/LinkButton"
import { Page } from "@/components/Page"
import { ScopeChip } from "@/components/ScopeChip"
import { SearchField } from "@/components/SearchField"
import { Box } from "@/features/broadcasts/Box"
import { CampaignNav } from "@/features/broadcasts/CampaignNav"
import { CountTabs } from "@/features/broadcasts/CountTabs"
import { ArchiveDesigns } from "@/features/designs/ArchiveDesigns"
import { DesignGrid, DesignGridSkeleton } from "@/features/designs/DesignGrid"
import { designLink, useDesigns } from "@/features/designs/designQueries"
import { useListCursor } from "@/features/inbox/listCursor"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useAddress } from "@/hooks/use-address"
import { useDebounced } from "@/hooks/use-debounced"
import { useSelection } from "@/hooks/use-selection"
import { usePageActions } from "@/lib/pageActions"
import { useProduct, useProductInbox } from "@/lib/products"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"

function DesignList() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { search } = useLocation()
  const { params, set } = useAddress()
  const inbox = useProductInbox()
  const product = useProduct().id
  const archived = params.get("archived") === "true"
  const q = params.get("q") ?? ""
  const query = useDebounced(q.trim(), 250)
  const designs = useDesigns(inbox, query, archived)
  const rows = (designs.data?.pages.flatMap((p) => p.items) ?? []).filter((d) => !archived || d.archived_at)
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const gallery = scoped("/broadcasts/designs/new", product)
  const open = (id: string) => void navigate(`${designLink(id)}${search}`)
  const { cursorId, moveCursor, openCursor } = useListCursor(rows, null, open, true, scroller, true, true)
  const selection = useSelection(archived ? [] : rows.map((d) => d.id), `${inbox}|${query}|${archived}`)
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
      title={t`Campaigns`}
      note={designs.data && !archived && !query ? `· ${rows.length}` : undefined}
      tabs={<CampaignNav />}
      scroller={scroller}
      actions={
        <LinkButton to={gallery}>
          <PlusIcon data-icon="inline-start" />
          <Trans>New design</Trans>
        </LinkButton>
      }
    >
      <p className="-mt-2 text-sm text-muted-foreground lg:-mt-4">
        <Trans>
          A design is how broadcasts, triggered e-mails and replies in conversations look. A scheduled broadcast goes
          with the version it was scheduled with; changing the design later does not change it.
        </Trans>
      </p>
      <SearchField
        input={input}
        label={t`Search designs`}
        value={q}
        onChange={(next) => set({ q: next })}
        onKey={(key) => (key === "Enter" ? openCursor() : moveCursor(key === "ArrowDown" ? 1 : -1))}
      />
      {designs.error && !designs.data ? (
        <ListError error={designs.error} onRetry={() => void designs.refetch()} />
      ) : designs.isPending || rows.length > 0 ? (
        <Box
          head={
            selection.count > 0 ? (
              <ArchiveDesigns designs={rows} selection={selection} />
            ) : (
              <CountTabs
                label={t`Show`}
                value={archived ? "archived" : "used"}
                items={[
                  ["used", t`In use`, archived ? undefined : rows.length],
                  ["archived", t`Archived`, archived ? rows.length : undefined],
                ]}
                onChange={(v) => set({ archived: v === "archived" ? "true" : "" })}
              />
            )
          }
          actions={selection.count === 0 && <ScopeChip />}
        >
          <div className="p-4">
            {designs.isPending ? (
              <DesignGridSkeleton />
            ) : (
              <DesignGrid
                rows={rows}
                cursorId={cursorId}
                selection={archived ? undefined : selection}
                search={search}
              />
            )}
          </div>
        </Box>
      ) : (
        <EmptyPage
          icon={<PaletteIcon />}
          title={query || archived ? <Trans>No designs match.</Trans> : <Trans>No designs yet</Trans>}
          action={
            !query &&
            !archived && (
              <LinkButton variant="outline" to={gallery}>
                <Trans>Browse the gallery</Trans>
              </LinkButton>
            )
          }
        />
      )}
      <MoreButton query={designs} />
      <p className="text-center text-sm text-muted-foreground">
        <Trans>
          Owners and admins make designs. Archived designs leave the list and keep their versions; drafts that use them
          still send.
        </Trans>
      </p>
    </Page>
  )
}

export function DesignsPage() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const { search } = useLocation()
  if (new URLSearchParams(search).has("template")) return <Navigate to={`/broadcasts/designs/new${search}`} replace />
  if (canManage) return <DesignList />
  return (
    <Page title={t`Campaigns`} tabs={<CampaignNav />}>
      <EmptyPage
        icon={<PaletteIcon />}
        title={<Trans>E-mail designs</Trans>}
        text={<Trans>Owners and admins make e-mail designs and send broadcasts.</Trans>}
      />
    </Page>
  )
}
