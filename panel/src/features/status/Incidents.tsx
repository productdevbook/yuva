import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { Trash2Icon } from "lucide-react"

import { ListError } from "@/components/ListError"
import { ListBulk, ListEmpty, ListFoot, ListFrame, ListTable, ListTabs, type ListColumn } from "@/components/List"
import { Button } from "@/components/ui/button"
import { useGo } from "@/features/public/useGo"
import { IncidentState, startOf } from "@/features/status/IncidentState"
import { useIncidentMutations, useIncidents, useStatusComponents, useStatusEach } from "@/features/status/queries"
import { isClosed, useStatusText } from "@/features/status/text"
import { useAddress } from "@/hooks/use-address"
import { useRows } from "@/hooks/use-rows"
import type { StatusIncident, StatusPage } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { formatShort, formatSpan } from "@/lib/format"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

const VIEWS = ["all", "active", "scheduled", "past"] as const

const viewOf = (i: StatusIncident) => (isClosed(i) ? "past" : i.state === "scheduled" ? "scheduled" : "active")

export function Incidents({ page }: { page: StatusPage }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const { params, set } = useAddress()
  const { at } = useGo()
  const text = useStatusText()
  const errorText = useErrorText()
  const query = useIncidents(page.id)
  const names = new Map((useStatusComponents(page.id).data ?? []).map((c) => [c.id, c.name]))
  const m = useIncidentMutations(page.id)
  const each = useStatusEach()
  const [confirm, dialog] = useConfirm()
  const view = VIEWS.find((v) => v === params.get("view")) ?? "all"
  const all = query.data?.pages.flatMap((p) => p.items) ?? []
  const rows = all.filter((i) => view === "all" || viewOf(i) === view)
  const list = useRows({
    title: t`History`,
    rows,
    to: (i) => at(`/status-pages/${page.id}/incidents/${i.id}`),
    scope: view,
    selectable: canManage ? (i) => !i.published_at : undefined,
  })
  const n = list.selection.count
  const remove = () =>
    confirm({
      title: <Plural value={n} one="Delete # draft?" other="Delete # drafts?" />,
      description: <Trans>They were never shown on the page.</Trans>,
      confirm: <Trans>Delete</Trans>,
      run: () =>
        void each([...list.selection.chosen], m.remove.mutateAsync).then(
          () => {
            list.selection.stop()
            toast(t`Deleted`)
          },
          (e: unknown) => void toast(errorText(e))
        ),
    })
  const lasted = (i: StatusIncident) => {
    if (!i.resolved_at) return undefined
    const span = formatSpan(
      Math.max(60, Math.round((Date.parse(i.resolved_at) - Date.parse(startOf(i))) / 1000)),
      i18n.locale
    )
    return t`lasted ${span}`
  }
  const columns: ListColumn<StatusIncident>[] = [
    {
      key: "what",
      head: t`What happened`,
      width: "minmax(220px,2fr)",
      main: true,
      cell: (i) => {
        const line = [
          i.kind === "maintenance" ? text.kind.maintenance : undefined,
          formatShort(startOf(i), i18n.locale),
          lasted(i),
          i.components
            .map((c) => names.get(c.component_id))
            .filter(Boolean)
            .join(", "),
        ].filter(Boolean)
        return (
          <span className="flex min-w-0 flex-col">
            <span dir="auto" className="truncate font-medium">
              {i.title}
            </span>
            <span className="truncate text-[13px] text-ink-quiet">{line.join(" · ")}</span>
          </span>
        )
      },
    },
    {
      key: "state",
      head: t`State`,
      width: "minmax(110px,0.7fr)",
      end: true,
      cell: (i) => <IncidentState incident={i} />,
    },
  ]
  const tabs: [(typeof VIEWS)[number], string][] = [
    ["all", t`All`],
    ["active", t`Open`],
    ["scheduled", t`Planned`],
    ["past", t`Past`],
  ]
  return (
    <>
      <ListFrame>
        <ListTabs
          label={t`Show`}
          current={view}
          tabs={tabs.map(([key, label]) => ({ key, label, onPick: () => set({ view: key === "all" ? "" : key }) }))}
        />
        {query.isPending ? (
          <ListTable label={t`History`} columns={[]} rows={[]} rowKey={String} loading />
        ) : query.error && all.length === 0 ? (
          <div className="p-4">
            <ListError error={query.error} onRetry={() => void query.refetch()} />
          </div>
        ) : all.length === 0 ? (
          <ListEmpty title={<Trans>No incidents and no maintenance so far.</Trans>} />
        ) : rows.length === 0 ? (
          <ListEmpty title={<Trans>Nothing here.</Trans>} />
        ) : (
          <ListTable
            label={t`History`}
            columns={columns}
            rows={rows}
            rowKey={(i) => i.id}
            to={list.to}
            name={(i) => i.title}
            selection={canManage ? list.selection : undefined}
            selectable={(i) => !i.published_at}
            cursorId={list.cursorId}
            bulk={
              <ListBulk selection={list.selection}>
                <Button variant="outline" size="sm" onClick={remove}>
                  <Trash2Icon data-icon="inline-start" />
                  <Trans>Delete</Trans>
                </Button>
              </ListBulk>
            }
          />
        )}
        {rows.length > 0 && (
          <ListFoot
            range={<Plural value={rows.length} one="# incident" other="# incidents" />}
            page={
              query.hasNextPage && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={query.isFetchingNextPage}
                  onClick={() => void query.fetchNextPage()}
                >
                  <Trans>Show more</Trans>
                </Button>
              )
            }
          />
        )}
      </ListFrame>
      {dialog}
    </>
  )
}
