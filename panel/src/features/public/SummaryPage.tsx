import "@/features/changelog/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, GlobeIcon, PlusIcon } from "lucide-react"
import { Suspense, useRef, useState } from "react"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { MenuButton } from "@/components/MenuButton"
import { Page } from "@/components/Page"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SearchField } from "@/components/SearchField"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Box } from "@/features/public/Box"
import { KIND_ICON, useKindName } from "@/features/public/kinds"
import { pageName, PublicNav } from "@/features/public/PublicNav"
import { SummaryReaders } from "@/features/public/SummaryReaders"
import { SummaryTable } from "@/features/public/SummaryTable"
import { SummaryWaiting } from "@/features/public/SummaryWaiting"
import { usePublicPage } from "@/features/public/usePublicPage"
import { isPublished, type PublicKind } from "@/features/public/usePublicPages"
import { useSummary } from "@/features/public/useSummary"
import { ViewTabs } from "@/features/public/ViewTabs"
import { useAddress } from "@/hooks/use-address"
import { lazy } from "@/lib/lazy"
import { usePageActions } from "@/lib/pageActions"
import { useSession } from "@/lib/session"

const CreateCenter = lazy(() => import("@/features/help/CreateCenter").then((m) => ({ default: m.CreateCenter })))
const CreateChangelog = lazy(() =>
  import("@/features/changelog/CreateChangelog").then((m) => ({ default: m.CreateChangelog }))
)
const CreateBoard = lazy(() => import("@/features/roadmap/CreateBoard").then((m) => ({ default: m.CreateBoard })))
const CreateStatusPage = lazy(() =>
  import("@/features/status/CreateStatusPage").then((m) => ({ default: m.CreateStatusPage }))
)
const ConnectSite = lazy(() => import("@/features/docs/ConnectSite").then((m) => ({ default: m.ConnectSite })))

type View = "all" | "published" | "hidden"

function Create({ kind, onClose }: { kind: PublicKind; onClose: () => void }) {
  const data = useSummary()
  const of = (k: PublicKind) => data.items.filter((i) => i.kind === k).map((i) => i.page as { inbox_id: string })
  const help = usePublicPage(of("help")).missing
  const updates = usePublicPage(of("updates")).missing
  const roadmap = usePublicPage(of("roadmap")).missing
  const status = usePublicPage(of("status")).missing
  return (
    <Suspense fallback={null}>
      {kind === "help" && <CreateCenter inboxes={help} onClose={onClose} />}
      {kind === "updates" && <CreateChangelog inboxes={updates} onClose={onClose} />}
      {kind === "roadmap" && <CreateBoard inboxes={roadmap} onClose={onClose} />}
      {kind === "status" && <CreateStatusPage inboxes={status} onClose={onClose} />}
      {kind === "docs" && <ConnectSite onClose={onClose} />}
    </Suspense>
  )
}

export function SummaryPage() {
  const { t } = useLingui()
  const { params, set } = useAddress()
  const { canManage } = useSession()
  const input = useRef<HTMLInputElement>(null)
  const [creating, setCreating] = useState<PublicKind | null>(null)
  const [open, setOpen] = useState(false)
  const data = useSummary()
  const kind = useKindName()
  const q = (params.get("q") ?? "").trim().toLocaleLowerCase()
  const asked = params.get("view")
  const view: View = asked === "published" || asked === "hidden" ? asked : "all"
  const published = data.items.filter(isPublished)
  const shown = data.items
    .filter((i) => (view === "all" ? true : isPublished(i) === (view === "published")))
    .filter((i) => !q || pageName(i).toLocaleLowerCase().includes(q))
  const kinds: PublicKind[] = ["help", "docs", "updates", "roadmap", "status"]
  const search = t`Search public pages`
  usePageActions({
    title: t`Public pages`,
    actions: [
      { id: "public-search", label: search, run: () => input.current?.focus() },
      ...(canManage ? [{ id: "public-new", label: t`New public page`, keys: "c", run: () => setOpen(true) }] : []),
    ],
  })
  return (
    <Page
      title={t`Public pages`}
      heading={t`Public pages`}
      tabs={<PublicNav />}
      actions={
        canManage && (
          <MenuButton
            open={open}
            onOpenChange={setOpen}
            align="end"
            button={
              <Button title={`${t`New public page`} (c)`}>
                <PlusIcon data-icon="inline-start" />
                <Trans>New public page</Trans>
                <ChevronDownIcon data-icon="inline-end" />
              </Button>
            }
          >
            {kinds.map((k) => {
              const Icon = KIND_ICON[k]
              return (
                <DropdownMenuItem key={k} onClick={() => setCreating(k)}>
                  <Icon />
                  {kind[k]}
                </DropdownMenuItem>
              )
            })}
          </MenuButton>
        )
      }
    >
      {data.error && data.items.length === 0 ? (
        <ListError error={data.error} onRetry={data.refetch} />
      ) : data.isPending ? (
        <RowSkeletons />
      ) : data.items.length === 0 ? (
        <EmptyPage
          icon={<GlobeIcon />}
          title={<Trans>No public pages yet</Trans>}
          text={<Trans>Help center, docs, updates, roadmap and status pages your customers read.</Trans>}
        />
      ) : (
        <>
          <SummaryWaiting data={data} />
          <SearchField input={input} label={search} value={params.get("q") ?? ""} onChange={(v) => set({ q: v })} />
          <Box
            bar={
              <ViewTabs
                label={t`Show`}
                value={view}
                onChange={(v) => set({ view: v === "all" ? "" : v })}
                views={[
                  ["all", t`All`, data.items.length],
                  ["published", t`Published`, published.length],
                  ["hidden", t`Not published`, data.items.length - published.length],
                ]}
              />
            }
            label={t`Public pages`}
          >
            {shown.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                <Trans>No page matches.</Trans>
              </p>
            ) : (
              <div className="-m-px [&>div]:rounded-none [&>div]:border-x-0 [&>div]:border-b-0">
                <SummaryTable items={shown} reports={data.reports} />
              </div>
            )}
          </Box>
          <SummaryReaders reports={data.reports} />
        </>
      )}
      {creating && <Create kind={creating} onClose={() => setCreating(null)} />}
    </Page>
  )
}
