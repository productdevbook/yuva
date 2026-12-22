import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { Trash2Icon } from "lucide-react"

import { Choices } from "@/components/Choices"
import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { RowTable } from "@/components/RowTable"
import { SelectionBar } from "@/components/SelectionBar"
import { Button } from "@/components/ui/button"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useGo } from "@/features/public/useGo"
import { IncidentState, startOf } from "@/features/status/IncidentState"
import { useIncidentMutations, useIncidents, useStatusEach } from "@/features/status/queries"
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
  if (query.isPending) return <RowSkeletons />
  if (query.error && all.length === 0) return <ListError error={query.error} onRetry={() => void query.refetch()} />
  if (all.length === 0) return <EmptyPage title={<Trans>No incidents and no maintenance so far.</Trans>} />
  return (
    <>
      {n > 0 ? (
        <SelectionBar selection={list.selection}>
          <Button variant="outline" onClick={remove}>
            <Trash2Icon data-icon="inline-start" />
            <Trans>Delete</Trans>
          </Button>
        </SelectionBar>
      ) : (
        <Choices
          label={t`Show`}
          value={view}
          options={[
            ["all", t`All`],
            ["active", t`Open`],
            ["scheduled", t`Planned`],
            ["past", t`Past`],
          ]}
          onChange={(v) => set({ view: v === "all" ? "" : v })}
        />
      )}
      {rows.length === 0 ? (
        <EmptyPage title={<Trans>Nothing here.</Trans>} />
      ) : (
        <RowTable
          list={list}
          head={t`What happened`}
          name={(i) => i.title}
          about={(i) => (i.kind === "maintenance" ? text.kind.maintenance : text.impact[i.impact])}
          columns={[
            { key: "state", head: t`State`, text: true, cell: (i) => <IncidentState incident={i} /> },
            {
              key: "lasted",
              head: t`Lasted`,
              from: "md",
              cell: (i) =>
                i.resolved_at &&
                formatSpan(
                  Math.max(60, Math.round((Date.parse(i.resolved_at) - Date.parse(startOf(i))) / 1000)),
                  i18n.locale
                ),
            },
            { key: "date", head: t`Started`, from: "sm", cell: (i) => formatShort(startOf(i), i18n.locale) },
          ]}
        />
      )}
      <MoreButton query={query} />
      {dialog}
    </>
  )
}
