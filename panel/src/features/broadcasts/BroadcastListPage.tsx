import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { Suspense, useRef, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { Page } from "@/components/Page"
import { RemovableChip } from "@/components/RemovableChip"
import { RowSkeletons } from "@/components/RowSkeletons"
import { ScopeChip } from "@/components/ScopeChip"
import { SearchField } from "@/components/SearchField"
import { Button } from "@/components/ui/button"
import { Box } from "@/features/broadcasts/Box"
import { useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { BroadcastTable, type Figure } from "@/features/broadcasts/BroadcastTable"
import { CampaignNav } from "@/features/broadcasts/CampaignNav"
import { CountTabs } from "@/features/broadcasts/CountTabs"
import { DeleteBroadcasts } from "@/features/broadcasts/DeleteBroadcasts"
import { broadcastLink } from "@/features/broadcasts/link"
import { deletable } from "@/features/broadcasts/state"
import { StatusNotice } from "@/features/broadcasts/StatusNotice"
import { useDuplication, useMayCreate } from "@/features/broadcasts/useDuplication"
import { useListCursor } from "@/features/inbox/listCursor"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useAddress } from "@/hooks/use-address"
import { useSelection } from "@/hooks/use-selection"
import type { Broadcast, BroadcastKind, BroadcastState } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { lazy } from "@/lib/lazy"
import { usePageActions } from "@/lib/pageActions"
import { useProductInbox } from "@/lib/products"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"

const NewBroadcastDialog = lazy(() =>
  import("@/features/broadcasts/NewBroadcastDialog").then((m) => ({ default: m.NewBroadcastDialog }))
)

export function BroadcastListPage<V extends string>({
  kind,
  label,
  head,
  create,
  search,
  empty,
  views,
  matches,
  about,
  figures,
  intro,
  note,
  above,
  below,
}: {
  kind: BroadcastKind
  label: string
  head: string
  create: string
  search: string
  empty: { icon: React.ReactNode; title: React.ReactNode }
  views: [value: V, label: string][]
  matches: (view: V, b: Broadcast) => boolean
  about: React.ComponentType<{ b: Broadcast }>
  figures: Figure[]
  intro?: React.ReactNode
  note?: React.ReactNode
  above?: (items: Broadcast[]) => React.ReactNode
  below?: (items: Broadcast[]) => React.ReactNode
}) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const text = useEnumText()
  const { canManage } = useSession()
  const inbox = useProductInbox()
  const { params, set } = useAddress()
  const [creating, setCreating] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const broadcasts = useBroadcasts(inbox, undefined, kind)
  const items = broadcasts.data?.pages.flatMap((p) => p.items) ?? []
  const q = params.get("q") ?? ""
  const needle = q.trim().toLowerCase()
  const state = params.get("state") as BroadcastState | null
  const view = views.find(([v]) => v === params.get("tab"))?.[0] ?? views[0][0]
  const rows = items.filter(
    (b) =>
      matches(view, b) &&
      (!state || b.state === state) &&
      (!needle || b.name.toLowerCase().includes(needle) || b.subject.toLowerCase().includes(needle))
  )
  const to = (b: Pick<Broadcast, "id">) => {
    const next = new URLSearchParams(params)
    next.delete("tab")
    if (view !== views[0][0]) next.set("from", view)
    const kept = next.toString()
    return `${broadcastLink(b.id)}${kept ? `?${kept}` : ""}`
  }
  const open = (id: string) => void navigate(to({ id }))
  const { cursorId, moveCursor, openCursor } = useListCursor(rows, null, open, !creating, scroller, true, true)
  const selection = useSelection(
    canManage ? rows.filter(deletable).map((b) => b.id) : [],
    `${view}|${inbox}|${q}|${state}`
  )
  const mayCreate = useMayCreate()
  const duplicate = useDuplication(rows.find((b) => b.id === cursorId))
  const narrowed = !!needle || !!state || view !== views[0][0]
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
  return (
    <Page title={t`Campaigns`} tabs={<CampaignNav />} scroller={scroller} actions={!blank && button}>
      {intro && <p className="-mt-2 text-sm text-muted-foreground lg:-mt-4">{intro}</p>}
      <StatusNotice />
      {above?.(items)}
      {!blank && (
        <SearchField
          input={input}
          label={search}
          value={q}
          onChange={(v) => set({ q: v })}
          onKey={(key) => (key === "Enter" ? openCursor() : moveCursor(key === "ArrowDown" ? 1 : -1))}
        />
      )}
      {broadcasts.error && !broadcasts.data ? (
        <ListError error={broadcasts.error} onRetry={() => void broadcasts.refetch()} />
      ) : blank ? (
        <EmptyPage {...empty} action={button} />
      ) : (
        <Box
          head={
            selection.count > 0 ? (
              <DeleteBroadcasts items={rows} selection={selection} />
            ) : (
              <CountTabs
                label={t`Show`}
                value={view}
                items={views.map(([v, name]) => [v, name, items.filter((b) => matches(v, b)).length] as const)}
                onChange={(v) => set({ tab: v === views[0][0] ? "" : v, state: "" })}
              />
            )
          }
          actions={
            selection.count === 0 && (
              <>
                {state && (
                  <RemovableChip label={t`Any status`} onRemove={() => set({ state: "" })}>
                    {text.broadcastState[state] ?? state}
                  </RemovableChip>
                )}
                <ScopeChip />
              </>
            )
          }
          foot={note && rows.length > 0 && <p>{note}</p>}
        >
          {broadcasts.isPending ? (
            <RowSkeletons />
          ) : rows.length > 0 ? (
            <BroadcastTable
              label={label}
              head={head}
              rows={rows}
              about={about}
              figures={figures}
              to={to}
              cursorId={cursorId}
              selection={canManage ? selection : undefined}
              menu={mayCreate}
            />
          ) : (
            <EmptyPage
              title={<Trans>Nothing here.</Trans>}
              action={
                narrowed && (
                  <Button variant="outline" onClick={() => set({ q: "", state: "", tab: "" })}>
                    <Trans>Clear the filters</Trans>
                  </Button>
                )
              }
            />
          )}
        </Box>
      )}
      <MoreButton query={broadcasts} />
      {!blank && below?.(items)}
      {creating && (
        <Suspense fallback={null}>
          <NewBroadcastDialog triggered={kind === "triggered"} onClose={() => setCreating(false)} />
        </Suspense>
      )}
    </Page>
  )
}
