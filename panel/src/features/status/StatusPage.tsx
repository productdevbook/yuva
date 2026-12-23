import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ActivityIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"

import { Page } from "@/components/Page"
import { PageTabs } from "@/components/PageTabs"
import { PanelDialog } from "@/components/PanelDialog"
import { StatusBadge } from "@/components/StatusBadge"
import { Button } from "@/components/ui/button"
import { OpenButton } from "@/features/public/OpenButton"
import { PageList } from "@/features/public/PageList"
import { PageSub } from "@/features/public/PageSub"
import { PagePreview } from "@/features/public/PagePreview"
import { useGo } from "@/features/public/useGo"
import { usePageMenu } from "@/features/public/usePageMenu"
import { usePublicPage } from "@/features/public/usePublicPage"
import type { ComponentDraft } from "@/features/status/ComponentForms"
import { Components } from "@/features/status/Components"
import { CreateStatusPage } from "@/features/status/CreateStatusPage"
import { IncidentForm } from "@/features/status/IncidentForm"
import { Incidents } from "@/features/status/Incidents"
import { MonitorForm } from "@/features/status/MonitorForm"
import { Monitors } from "@/features/status/Monitors"
import { useStatusMonitors } from "@/features/status/monitorQueries"
import { MonitorToken } from "@/features/status/MonitorToken"
import { Now } from "@/features/status/Now"
import { RecentNotices } from "@/features/status/RecentNotices"
import { Reach } from "@/features/status/Reach"
import { Waiting } from "@/features/status/Waiting"
import { useOpenIncidents, usePatchStatusPage, useStatusPages, useStatusPreview } from "@/features/status/queries"
import { StatusSettings } from "@/features/status/StatusSettings"
import { isClosed } from "@/features/status/text"
import { useAddress } from "@/hooks/use-address"
import type { StatusIncidentKind, StatusMonitorWithToken, StatusPage as Entity } from "@/lib/api"
import { usePageActions } from "@/lib/pageActions"
import { useSession } from "@/lib/session"

type Part = "now" | "incidents" | "monitors" | "subscribers"

function Preview({ page, onClose }: { page: Entity; onClose: () => void }) {
  return (
    <PagePreview
      name={page.name}
      published={page.published}
      query={useStatusPreview(page.id, true)}
      onClose={onClose}
    />
  )
}

function Status({ page }: { page: Entity }) {
  const { t, i18n } = useLingui()
  const { params, set } = useAddress()
  const { go, at } = useGo()
  const { canManage } = useSession()
  const save = usePatchStatusPage(page.id)
  const reporting = params.get("new") === "incident"
  const [chosen, choose] = useState<StatusIncidentKind>()
  const telling = chosen ?? (reporting ? "incident" : undefined)
  const setTelling = (kind?: StatusIncidentKind) => {
    choose(kind)
    if (!kind && reporting) set({ new: "" })
  }
  const [draft, setDraft] = useState<ComponentDraft>()
  const [watching, setWatching] = useState(false)
  const [token, setToken] = useState<StatusMonitorWithToken>()
  const [aside, setAside] = useState<"waiting" | "notices">()
  const running = (useOpenIncidents(page.id).data?.items ?? []).filter((i) => !isClosed(i) && i.published_at).length
  const monitors = useStatusMonitors(page.id).data?.length
  const asked = params.get("tab")
  const part: Part = asked === "incidents" || asked === "monitors" || asked === "subscribers" ? asked : "now"
  const show = (tab: string) => set({ tab: tab === "now" ? "" : tab, view: "", state: "" })
  const parts: [Part, string, number?][] = [
    ["now", t`Now`, running || undefined],
    ["incidents", t`History`],
    ["monitors", t`Monitors`, monitors || undefined],
    ["subscribers", t`Subscribers`],
  ]
  const { list_id } = page.email_subscribers
  const add = (next: ComponentDraft) => {
    show("now")
    setDraft(next)
  }
  const menu = usePageMenu({
    title: t`Status`,
    page,
    save,
    preview: (onClose) => <Preview page={page} onClose={onClose} />,
    extra: [
      { id: "status-plan", label: t`Plan maintenance`, keys: "M", run: () => setTelling("maintenance") },
      { id: "status-waiting", label: t`Drafts and expiring certificates`, run: () => setAside("waiting") },
      { id: "status-notices", label: t`Recent notices`, run: () => setAside("notices") },
      ...(canManage
        ? [
            { id: "status-monitor-add", label: t`Add monitor`, run: () => setWatching(true) },
            { id: "status-component", label: t`Add component`, run: () => add({ kind: "component" }) },
            { id: "status-group", label: t`Add group`, run: () => add({ kind: "group" }) },
            {
              id: "status-subscribers",
              label: t`Subscribers`,
              run: () => (list_id ? go(`/broadcasts/lists/${list_id}`) : show("settings")),
            },
            { id: "status-settings", label: t`Settings`, run: () => show("settings") },
          ]
        : []),
    ],
  })
  const primary = {
    label: t`Report a problem`,
    icon: <TriangleAlertIcon aria-hidden className="y-i" size={16} />,
    run: () => setTelling("incident"),
  }
  usePageActions({
    title: t`Status`,
    actions: [
      { id: "status-new", label: primary.label, keys: "c", run: primary.run },
      ...(canManage ? [{ id: "status-monitor", label: t`Add monitor`, run: () => setWatching(true) }] : []),
      ...parts.map(([v, label], i) => ({ id: `status-${v}`, label, keys: String(i + 1), run: () => show(v) })),
    ],
  })
  const button = (
    <Button title={`${primary.label} (c)`} onClick={primary.run}>
      {primary.icon}
      {primary.label}
    </Button>
  )
  return (
    <Page
      title={t`Status`}
      sub={
        <PageSub name={page.name} published={page.published}>
          {page.email_subscribers.enabled ? (
            <Plural
              value={page.email_subscribers.counts.subscribed}
              _0="No subscribers yet"
              one="# subscriber"
              other="# subscribers"
            />
          ) : (
            <Trans>Tell your customers what works before they ask.</Trans>
          )}
        </PageSub>
      }
      nav={
        <PageTabs
          label={t`Status`}
          current={part}
          tabs={parts.map(([key, label, count]) => ({
            key,
            label,
            to: at("/status", key === "now" ? {} : { tab: key }),
            count: count !== undefined && <span className="y-bd">{i18n.number(count)}</span>,
          }))}
        />
      }
      actions={
        <>
          {page.published && (
            <OpenButton href={page.url} className="max-sm:hidden">
              <Trans>Open page</Trans>
            </OpenButton>
          )}
          {button}
          {menu.menu}
        </>
      }
      page="Status"
    >
      {menu.rest}
      {part === "incidents" ? (
        <Incidents page={page} />
      ) : part === "monitors" ? (
        <Monitors page={page} />
      ) : part === "subscribers" ? (
        <Reach page={page} />
      ) : (
        <>
          <Now page={page} />
          <Components page={page} draft={draft} onDraft={setDraft} />
        </>
      )}
      {aside === "waiting" && (
        <PanelDialog
          title={<Trans>Drafts and expiring certificates</Trans>}
          onClose={() => setAside(undefined)}
          className="sm:max-w-[640px]"
        >
          <Waiting
            page={page}
            empty={
              <p className="y-q">
                <Trans>No draft incident, and no certificate expires soon.</Trans>
              </p>
            }
          />
        </PanelDialog>
      )}
      {aside === "notices" && (
        <PanelDialog
          title={<Trans>Recent notices</Trans>}
          onClose={() => setAside(undefined)}
          className="sm:max-w-[640px]"
        >
          <RecentNotices page={page} />
        </PanelDialog>
      )}
      {telling && (
        <IncidentForm
          page={page}
          kind={telling}
          onClose={() => setTelling(undefined)}
          onDone={(i) => go(`/status-pages/${page.id}/incidents/${i.id}`)}
        />
      )}
      {watching && <MonitorForm pageId={page.id} onClose={() => setWatching(false)} onToken={setToken} />}
      {token && <MonitorToken monitor={token} onClose={() => setToken(undefined)} />}
    </Page>
  )
}

export function StatusPage() {
  const { t } = useLingui()
  const { params, set } = useAddress()
  const { canManage } = useSession()
  const query = useStatusPages()
  const { pages, current: own, missing } = usePublicPage(query.data)
  const current = query.data?.find((p) => p.id === params.get("page")) ?? own
  if (current) {
    if (params.get("tab") === "settings" && canManage)
      return <StatusSettings key={current.id} page={current} onBack={() => set({ tab: "" })} />
    return <Status key={current.id} page={current} />
  }
  return (
    <PageList
      title={t`Status`}
      icon={<ActivityIcon />}
      text={<Trans>Tell your customers what works before they ask.</Trans>}
      create={t`Create status page`}
      query={query}
      pages={pages}
      missing={missing}
      columns={[{ key: "now", head: t`Now`, text: true, cell: (p) => <StatusBadge state={p.state} /> }]}
      dialog={(inboxes, onClose) => <CreateStatusPage inboxes={inboxes} onClose={onClose} />}
    />
  )
}
