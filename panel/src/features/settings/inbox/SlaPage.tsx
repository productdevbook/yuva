import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { ListEmpty } from "@/components/List"
import { Pill } from "@/components/Pill"
import { useHome } from "@/features/overview/queries"
import { usePolicyText } from "@/features/settings/inbox/policyForm"
import { Loaded } from "@/features/settings/Loaded"
import { RowMenu, useMoveActions } from "@/features/settings/RowMenu"
import { SettingsPage } from "@/features/settings/SettingsPage"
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
const COLUMNS = "40px minmax(0,2fr) 110px 110px 110px 150px 32px"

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
  if (!t7 || t7.met + t7.missed === 0) return <span className="y-q">–</span>
  const share = new Intl.NumberFormat(i18n.locale, { style: "percent" }).format(t7.met / (t7.met + t7.missed))
  const missed = new Intl.NumberFormat(i18n.locale).format(t7.missed)
  return (
    <span>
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
    <section className="y-cd">
      <div className="y-figs" style={{ "--n": 2 } as React.CSSProperties}>
        <div className="y-fig">
          <p className="y-lb">
            <Trans>On time, 7 days</Trans>
          </p>
          <p className="y-v">
            {t7 && t7.met + t7.missed > 0
              ? new Intl.NumberFormat(i18n.locale, { style: "percent" }).format(t7.met / (t7.met + t7.missed))
              : "–"}
          </p>
          <p className="y-cmp">
            {t7 && t7.met + t7.missed > 0 ? (
              <Trans>
                {num.format(t7.met)} on time, {num.format(t7.missed)} missed
              </Trans>
            ) : (
              <Trans>No targets ended in these days.</Trans>
            )}
          </p>
        </div>
        <div className="y-fig">
          <p className="y-lb">
            <Trans>Over target now</Trans>
          </p>
          <p className="y-v">{over === undefined ? "–" : num.format(over)}</p>
          {!!over && (
            <p className="y-cmp">
              <Link to="/inbox?view=all&sla_state=breached" className="y-lk">
                <Trans>See in the inbox</Trans>
              </Link>
            </p>
          )}
        </div>
      </div>
    </section>
  )
}

export function SlaPage() {
  const { t, i18n } = useLingui()
  const qc = useQueryClient()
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
  const time = (minutes?: number) => (minutes === undefined ? "–" : formatDuration(minutes * 60, i18n.locale))
  return (
    <SettingsPage
      part="sla"
      page="Sla"
      wide
      intro={
        <Trans>
          How fast each conversation should get a reply. The first policy that matches a conversation applies.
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
            <section className="y-cd" aria-label={t`Policies`}>
              {rows.length === 0 ? (
                <ListEmpty
                  title={<Trans>No policies yet</Trans>}
                  text={<Trans>Conversations have no reply-time targets.</Trans>}
                  action={add}
                />
              ) : (
                <div className="y-tb" role="table" style={{ "--cols": COLUMNS } as React.CSSProperties}>
                  <div className="y-tr y-hd" role="row">
                    <div className="y-c" role="columnheader">
                      <Trans>Order</Trans>
                    </div>
                    <div className="y-c" role="columnheader">
                      <Trans>Policy</Trans>
                    </div>
                    <div className="y-c y-num" role="columnheader">
                      <Trans>First reply</Trans>
                    </div>
                    <div className="y-c y-num" role="columnheader">
                      <Trans>Next reply</Trans>
                    </div>
                    <div className="y-c y-num" role="columnheader">
                      <Trans>Resolution</Trans>
                    </div>
                    <div className="y-c y-num" role="columnheader">
                      <Trans>7 days</Trans>
                    </div>
                    <div className="y-c" role="columnheader">
                      <span className="y-vh">
                        <Trans>Actions</Trans>
                      </span>
                    </div>
                  </div>
                  {rows.map((p, n) => {
                    return (
                      <div key={p.id} className="y-tr y-cl relative" role="row">
                        <div className="y-c y-ph-hide" role="cell">
                          {n + 1}
                        </div>
                        <div className="y-c y-k1" role="cell">
                          <Link
                            to={`/settings/sla/${p.id}`}
                            className={cn("y-b5 after:absolute after:inset-0", !p.enabled && "y-q")}
                            dir="auto"
                          >
                            {p.name}
                          </Link>
                          {!p.enabled && (
                            <Pill className="ms-2">
                              <Trans>Off</Trans>
                            </Pill>
                          )}
                          <br />
                          <span className="y-s13 y-q">{text(p)}</span>
                        </div>
                        <div className="y-c y-num y-end" role="cell">
                          {time(p.first_reply_minutes)}
                        </div>
                        <div className="y-c y-num y-sm" role="cell">
                          {time(p.next_reply_minutes)}
                        </div>
                        <div className="y-c y-num y-ph-hide" role="cell">
                          {time(p.resolution_minutes)}
                        </div>
                        <div className="y-c y-num y-ph-hide" role="cell">
                          <Share sla={week?.groups?.find((g) => g.key === p.id)?.totals.sla} />
                        </div>
                        <div
                          className="y-c relative max-sm:col-start-2 max-sm:row-start-2 max-sm:justify-self-end"
                          role="cell"
                        >
                          <RowMenu name={p.name} actions={moves(ids, p.id, order.mutate, order.isPending)} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
              {order.error ? (
                <div className="px-4 py-3">
                  <ErrorAlert error={order.error} />
                </div>
              ) : null}
              <div className="y-cf y-s13 y-q">
                <Trans>Time outside business hours is not counted.</Trans>
              </div>
            </section>
          )
        }}
      </Loaded>
    </SettingsPage>
  )
}
