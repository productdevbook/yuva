import "@/features/help/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { BookOpenIcon, PlusIcon } from "lucide-react"
import { useState } from "react"

import { Page } from "@/components/Page"
import { PanelDialog } from "@/components/PanelDialog"
import { PageTabs } from "@/components/PageTabs"
import { Button } from "@/components/ui/button"
import { Articles } from "@/features/help/Articles"
import {
  useHelpCenters,
  useHelpCollections,
  useHelpPreview,
  useHelpReport,
  useUpdateHelpCenter,
} from "@/features/help/centerQueries"
import { Collections } from "@/features/help/Collections"
import { CreateCenter } from "@/features/help/CreateCenter"
import { HelpImport } from "@/features/help/HelpImport"
import { HelpSettings } from "@/features/help/HelpSettings"
import { HelpTop } from "@/features/help/HelpTop"
import { NewArticle } from "@/features/help/NewArticle"
import { SearchGaps } from "@/features/help/SearchGaps"
import { PageList } from "@/features/public/PageList"
import { rangeOf } from "@/features/public/Tiles"
import { PagePreview } from "@/features/public/PagePreview"
import { PageSub } from "@/features/public/PageSub"
import { useGo } from "@/features/public/useGo"
import { usePageMenu } from "@/features/public/usePageMenu"
import { usePublicPage } from "@/features/public/usePublicPage"
import { useAddress } from "@/hooks/use-address"
import type { HelpCenter } from "@/lib/api"
import { usePageActions } from "@/lib/pageActions"
import { useSession } from "@/lib/session"

type Part = "articles" | "collections" | "report"

function Preview({ center, onClose }: { center: HelpCenter; onClose: () => void }) {
  return (
    <PagePreview
      name={center.name}
      published={center.published}
      query={useHelpPreview(center.id, true)}
      onClose={onClose}
    />
  )
}

function Center({ center }: { center: HelpCenter }) {
  const { t, i18n } = useLingui()
  const { params, set } = useAddress()
  const { at } = useGo()
  const { canManage } = useSession()
  const save = useUpdateHelpCenter(center.id)
  const collections = useHelpCollections(center.id).data ?? []
  const [chosen, setWriting] = useState<string | null>(null)
  const asked = params.get("new") === "article"
  const writing = chosen ?? (asked ? (params.get("title") ?? "") : null)
  const [grouping, setGrouping] = useState(false)
  const [stats, setStats] = useState(false)
  const tab = params.get("tab")
  const part: Part = tab === "collections" || tab === "report" ? tab : "articles"
  const show = (tab: string) =>
    set({ tab: tab === "articles" ? "" : tab, q: "", state: "", readers: "", collection: "", days: "" })
  const parts: [Part, string][] = [
    ["articles", t`Articles`],
    ["collections", t`Collections`],
    ["report", t`Search gaps`],
  ]
  const menu = usePageMenu({
    title: t`Help center`,
    page: center,
    save,
    preview: (onClose) => <Preview center={center} onClose={onClose} />,
    extra: [
      { id: "help-stats", label: t`What readers did`, run: () => setStats(true) },
      { id: "help-collections", label: t`Manage collections`, run: () => show("collections") },
      { id: "help-import", label: t`Import articles`, run: () => show("import") },
      ...(canManage ? [{ id: "help-settings", label: t`Settings`, run: () => show("settings") }] : []),
    ],
  })
  const onCollections = part === "collections"
  const create = onCollections
    ? { label: t`New collection`, run: () => setGrouping(true) }
    : { label: t`New article`, run: () => setWriting("") }
  usePageActions({
    title: t`Help center`,
    actions: [
      { id: "help-new", label: create.label, keys: "c", run: create.run },
      ...parts.map(([v, label], i) => ({ id: `help-${v}`, label, keys: String(i + 1), run: () => show(v) })),
    ],
  })
  const button = (
    <Button title={`${create.label} (c)`} onClick={create.run}>
      <PlusIcon aria-hidden className="y-i" size={16} />
      {create.label}
    </Button>
  )
  const days = rangeOf(params.get("days"))
  const report = useHelpReport(center.id, days)
  const gaps = report.data?.no_result_queries.length
  const empty = onCollections ? collections.length === 0 : center.counts.articles === 0
  return (
    <Page
      title={t`Help center`}
      sub={
        <PageSub name={center.name} published={center.published}>
          <Trans>Articles your customers read before they write to you.</Trans>
        </PageSub>
      }
      nav={
        <PageTabs
          label={t`Help center`}
          current={part}
          tabs={[
            { key: "articles", to: at("/knowledge"), label: t`Articles`, count: center.counts.articles },
            {
              key: "collections",
              to: at("/knowledge", { tab: "collections" }),
              label: t`Collections`,
              count: center.counts.collections,
            },
            { key: "report", to: at("/knowledge", { tab: "report" }), label: t`Search gaps`, count: gaps || undefined },
          ].map((tab) => ({
            ...tab,
            count: tab.count !== undefined && <span className="y-bd">{i18n.number(tab.count)}</span>,
          }))}
        />
      }
      actions={
        <>
          {!empty && button}
          {menu.menu}
        </>
      }
      page="HelpCenter"
    >
      {menu.rest}
      {part === "report" ? (
        <SearchGaps center={center} report={report} onWrite={setWriting} />
      ) : onCollections ? (
        <Collections
          center={center}
          creating={grouping}
          onCreate={() => setGrouping(true)}
          onClose={() => setGrouping(false)}
        />
      ) : (
        <Articles center={center} collections={collections} create={button} report={report.data} />
      )}
      {stats && (
        <PanelDialog
          title={<Trans>What readers did</Trans>}
          onClose={() => setStats(false)}
          className="sm:max-w-[640px]"
        >
          <HelpTop
            center={center}
            report={report.data}
            loading={report.isPending}
            days={days}
            onDays={(d) => set({ days: d === 30 ? "" : String(d) })}
          />
        </PanelDialog>
      )}
      {writing !== null && (
        <NewArticle
          center={center}
          collections={collections}
          collectionId={params.get("collection") ?? ""}
          title={writing}
          onClose={() => {
            setWriting(null)
            if (asked) set({ new: "", title: "" })
          }}
        />
      )}
    </Page>
  )
}

export function HelpPage() {
  const { t, i18n } = useLingui()
  const { params, set } = useAddress()
  const { canManage } = useSession()
  const centers = useHelpCenters()
  const { pages, current, missing } = usePublicPage(centers.data)
  const tab = params.get("tab")
  if (current) {
    const back = () => set({ tab: "" })
    if (tab === "settings" && canManage) return <HelpSettings key={current.id} center={current} onBack={back} />
    if (tab === "import") return <HelpImport key={current.id} center={current} onBack={back} />
    return <Center key={current.id} center={current} />
  }
  return (
    <PageList
      title={t`Help center`}
      icon={<BookOpenIcon />}
      text={<Trans>Articles your customers read before they write to you.</Trans>}
      create={t`Create help center`}
      query={centers}
      pages={pages}
      missing={missing}
      columns={[
        {
          key: "articles",
          head: t`Articles`,
          cell: (c) => new Intl.NumberFormat(i18n.locale).format(c.counts.articles),
        },
      ]}
      dialog={(inboxes, onClose) => <CreateCenter inboxes={inboxes} onClose={onClose} />}
    />
  )
}
