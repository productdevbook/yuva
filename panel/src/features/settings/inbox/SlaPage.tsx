import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { ListEmpty } from "@/components/List"
import { SettingCard } from "@/components/SettingRow"
import { SortRow, SortRows } from "@/components/SortRows"
import { Badge } from "@/components/ui/badge"
import { useHome } from "@/features/overview/queries"
import { usePolicyText } from "@/features/settings/inbox/policyForm"
import { Loaded } from "@/features/settings/Loaded"
import { RowMenu, useMoveActions } from "@/features/settings/RowMenu"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useIsMobile } from "@/hooks/use-mobile"
import { api, joinArrays, unwrap } from "@/lib/api"
import { formatDuration } from "@/lib/format"
import { keys } from "@/lib/keys"
import type { components } from "@/lib/schema.gen"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { useSlaPolicies } from "@/lib/workspace"
import { addDays, browserZone, localParts } from "@/lib/zones"

type Sla = components["schemas"]["ReportSla"]

const LIMIT = 100
const COLUMNS = "24px 24px minmax(0,2fr) repeat(3,minmax(72px,1fr)) minmax(96px,1fr) 32px"

function tally(sla?: Sla) {
  if (!sla) return undefined
  const parts = [sla.first_reply, sla.next_reply, sla.resolution]
  return {
    met: parts.reduce((n, p) => n + p.met, 0),
    missed: parts.reduce((n, p) => n + p.breached, 0),
  }
}

function useWeek() {
  const { workspaceId: ws } = useSession()
  const [query] = useState(() => {
    const timezone = browserZone()
    const to = localParts(timezone, new Date()).date
    return { timezone, to, from: addDays(to, -6), metrics: ["sla" as const], group_by: ["sla_policy" as const] }
  })
  return useQuery({
    queryKey: [...keys.stats(ws), "report", "sla-policies", query],
    queryFn: () => unwrap(api.GET("/v1/reports", { params: { query }, querySerializer: joinArrays("group_by") })),
    staleTime: 300_000,
  }).data
}

function Share({ sla }: { sla?: Sla }) {
  const { i18n } = useLingui()
  const t7 = tally(sla)
  if (!t7 || t7.met + t7.missed === 0) return <span className="text-ink-quiet">–</span>
  const share = new Intl.NumberFormat(i18n.locale, { style: "percent" }).format(t7.met / (t7.met + t7.missed))
  const missed = new Intl.NumberFormat(i18n.locale).format(t7.missed)
  return (
    <span className="tabular-nums">
      <Trans>
        {share} · {missed} missed
      </Trans>
    </span>
  )
}

function Figures({ sla }: { sla?: Sla }) {
  const { i18n } = useLingui()
  const home = useHome().data
  const t7 = tally(sla)
  const num = new Intl.NumberFormat(i18n.locale)
  const over = home?.inbox.sla_breached
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-xl border bg-card [&>*+*]:border-s">
      <div className="flex flex-col p-4">
        <span className="text-[13px] text-ink-quiet">
          <Trans>On time, last 7 days</Trans>
        </span>
        <span className="text-2xl leading-8 font-semibold tabular-nums">
          {t7 && t7.met + t7.missed > 0
            ? new Intl.NumberFormat(i18n.locale, { style: "percent" }).format(t7.met / (t7.met + t7.missed))
            : "–"}
        </span>
        <span className="text-[13px] text-ink-quiet">
          {t7 && t7.met + t7.missed > 0 ? (
            <Trans>
              {num.format(t7.met)} on time, {num.format(t7.missed)} missed
            </Trans>
          ) : (
            <Trans>No targets ended in these days.</Trans>
          )}
        </span>
      </div>
      <div className="flex flex-col p-4">
        <span className="text-[13px] text-ink-quiet">
          <Trans>Over target now</Trans>
        </span>
        <span className="text-2xl leading-8 font-semibold tabular-nums">
          {over === undefined ? "–" : num.format(over)}
        </span>
        {!!over && (
          <Link to="/inbox?view=all&sla_state=breached" className="text-[13px] font-medium text-link hover:underline">
            <Trans>See them in the inbox</Trans>
          </Link>
        )}
      </div>
    </div>
  )
}

export function SlaPage() {
  const { t, i18n } = useLingui()
  const qc = useQueryClient()
  const narrow = useIsMobile()
  const { workspaceId: ws } = useSession()
  const policies = useSlaPolicies()
  const text = usePolicyText()
  const moves = useMoveActions()
  const week = useWeek()
  const order = useMutation({
    mutationFn: (ids: string[]) => unwrap(api.PUT("/v1/sla-policies/order", { body: { ids } })),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.slaPolicies(ws) }),
  })
  const count = policies.data?.length ?? 0
  const add = count < LIMIT && (
    <LinkButton to="/settings/sla/new">
      <PlusIcon data-icon="inline-start" />
      <Trans>Add policy</Trans>
    </LinkButton>
  )
  const time = (minutes?: number) =>
    minutes === undefined ? <span className="text-ink-quiet">–</span> : formatDuration(minutes * 60, i18n.locale)
  return (
    <SettingsPage
      part="sla"
      wide
      meta={policies.data && <Badge variant="secondary">{new Intl.NumberFormat(i18n.locale).format(count)}</Badge>}
      intro={
        <Trans>
          How fast each conversation should get a reply. The first policy that is on and matches applies; targets count
          in each inbox's business hours.
        </Trans>
      }
      actions={add}
    >
      <Figures sla={week?.totals.sla} />
      <Loaded query={policies}>
        {(data) => {
          const rows = data.toSorted((a, b) => a.position - b.position)
          const ids = rows.map((x) => x.id)
          return (
            <SettingCard label={t`Policies`}>
              {rows.length === 0 ? (
                <ListEmpty
                  title={<Trans>No policies yet</Trans>}
                  text={<Trans>Conversations have no reply-time targets.</Trans>}
                  action={add}
                />
              ) : (
                !narrow && (
                  <div
                    className="grid min-h-9 items-center gap-3 px-4 text-xs font-medium text-ink-quiet"
                    style={{ gridTemplateColumns: COLUMNS }}
                  >
                    <span />
                    <span>
                      <Trans>Order</Trans>
                    </span>
                    <span>
                      <Trans>Policy</Trans>
                    </span>
                    <span className="text-end">
                      <Trans>First reply</Trans>
                    </span>
                    <span className="text-end">
                      <Trans>Next reply</Trans>
                    </span>
                    <span className="text-end">
                      <Trans>Resolution</Trans>
                    </span>
                    <span className="text-end">
                      <Trans>7 days</Trans>
                    </span>
                    <span />
                  </div>
                )
              )}
              <SortRows ids={ids} onOrder={order.mutate}>
                {rows.map((p, n) => (
                  <SortRow
                    key={p.id}
                    id={p.id}
                    ids={ids}
                    name={p.name}
                    onOrder={order.mutate}
                    disabled={order.isPending}
                  >
                    {(handle) => {
                      const name = (
                        <Link to={`/settings/sla/${p.id}`} className="flex min-w-0 flex-col py-2 hover:underline">
                          <span
                            className={cn("flex items-center gap-2 font-medium", !p.enabled && "text-ink-quiet")}
                            dir="auto"
                          >
                            <span className="truncate">{p.name}</span>
                            {!p.enabled && (
                              <Badge variant="outline">
                                <Trans>Off</Trans>
                              </Badge>
                            )}
                          </span>
                          <span className="text-[13px] text-ink-quiet">{text(p)}</span>
                        </Link>
                      )
                      const menu = (
                        <RowMenu
                          name={p.name}
                          actions={moves(
                            rows.map((x) => x.id),
                            p.id,
                            order.mutate,
                            order.isPending
                          )}
                        />
                      )
                      const share = <Share sla={week?.groups?.find((g) => g.key === p.id)?.totals.sla} />
                      return narrow ? (
                        <div className="flex min-h-14 items-center gap-2 ps-4 pe-2">
                          {handle}
                          <div className="flex min-w-0 flex-1 flex-col">
                            {name}
                            <span className="pb-2 text-[13px]">{share}</span>
                          </div>
                          {menu}
                        </div>
                      ) : (
                        <div className="grid min-h-14 items-center gap-3 px-4" style={{ gridTemplateColumns: COLUMNS }}>
                          {handle}
                          <span className="text-ink-quiet tabular-nums">{n + 1}</span>
                          {name}
                          <span className="text-end tabular-nums">{time(p.first_reply_minutes)}</span>
                          <span className="text-end tabular-nums">{time(p.next_reply_minutes)}</span>
                          <span className="text-end tabular-nums">{time(p.resolution_minutes)}</span>
                          <span className="text-end">{share}</span>
                          {menu}
                        </div>
                      )
                    }}
                  </SortRow>
                ))}
              </SortRows>
              {order.error ? (
                <div className="px-4 py-3">
                  <ErrorAlert error={order.error} />
                </div>
              ) : null}
            </SettingCard>
          )
        }}
      </Loaded>
      {count > 1 && (
        <p className="text-[13px] text-ink-quiet">
          <Trans>Drag a row by its handle, or use its menu; a policy that is off is skipped. At most 100.</Trans>
        </p>
      )}
    </SettingsPage>
  )
}
