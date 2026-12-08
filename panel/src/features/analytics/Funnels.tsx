import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { FilterIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { useSearchParams } from "react-router"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { offersPersistent, useCurrentProperty } from "@/features/analytics/current"
import { FunnelDialog } from "@/features/analytics/FunnelDialog"
import { FunnelProblem, FunnelReport } from "@/features/analytics/FunnelReport"
import { useDeleteFunnel, useFunnelReport, useFunnels, useGoals, type FunnelRange } from "@/features/analytics/queries"
import { useGoalText } from "@/features/analytics/goalText"
import { useView } from "@/features/analytics/state"
import { Card, CardBody } from "@/features/reports/Card"
import type { AnalyticsFunnel, AnalyticsGoal, AnalyticsRange } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

const PERIODS = ["today", "yesterday", "7d", "28d", "30d", "90d", "month", "last_month"] as const

function funnelRange(r: AnalyticsRange): FunnelRange | null {
  const period = PERIODS.find((p) => p === r.period)
  if (period) return { period }
  return r.from && r.to ? { from: r.from, to: r.to } : null
}

function Funnel({ funnel, goals, onBack }: { funnel: AnalyticsFunnel; goals: AnalyticsGoal[]; onBack?: () => void }) {
  const { canManage } = useSession()
  const property = useCurrentProperty()
  const { view } = useView()
  const range = funnelRange(view.range)
  const report = useFunnelReport(property.id, funnel.id, range)
  const remove = useDeleteFunnel(property.id)
  const [confirm, dialog] = useConfirm()
  const [editing, setEditing] = useState(false)
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="me-auto text-lg font-medium">{funnel.name}</h2>
        {canManage && (
          <>
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Trans>Edit</Trans>
            </Button>
            <Button
              variant="ghost"
              onClick={() =>
                confirm({
                  title: <Trans>Delete the funnel “{funnel.name}”?</Trans>,
                  description: <Trans>Its goals stay.</Trans>,
                  confirm: <Trans>Delete funnel</Trans>,
                  run: () => remove.mutate(funnel.id, { onSuccess: onBack }),
                })
              }
            >
              <Trans>Delete</Trans>
            </Button>
          </>
        )}
      </div>
      <ErrorAlert error={remove.error} />
      {!range || report.error ? (
        <FunnelProblem error={report.error} tooLong={!range} />
      ) : report.data ? (
        <FunnelReport report={report.data} consented={offersPersistent(property)} />
      ) : (
        <Skeleton className="h-48 w-full" />
      )}
      <p className="text-xs text-muted-foreground">
        <Trans>
          Counts the visitors who reached each step after the ones before it, within one visit on one day. Numbers are
          at most ten minutes old.
        </Trans>
      </p>
      {editing && <FunnelDialog funnel={funnel} goals={goals} onClose={() => setEditing(false)} />}
      {dialog}
    </div>
  )
}

export function Funnels() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const property = useCurrentProperty()
  const describe = useGoalText()
  const funnels = useFunnels(property.id)
  const goals = useGoals(property.id)
  const [params, setParams] = useSearchParams()
  const [creating, setCreating] = useState(false)
  const open = (id?: string) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      if (id) next.set("funnel", id)
      else next.delete("funnel")
      return next
    })
  const error = funnels.error ?? goals.error
  if (error) return <ListError error={error} onRetry={() => void funnels.refetch()} />
  if (!funnels.data || !goals.data) return <RowSkeletons count={4} />
  const list = funnels.data
  const shown = list.find((f) => f.id === params.get("funnel")) ?? list[0]
  const byId = new Map(goals.data.map((g) => [g.id, g]))
  const few = goals.data.length < 2
  const add = canManage && !few && (
    <Button onClick={() => setCreating(true)} className="self-start">
      <PlusIcon data-icon="inline-start" />
      <Trans>New funnel</Trans>
    </Button>
  )
  return (
    <section aria-label={t`Funnels`} className="flex flex-col gap-3">
      {list.length === 0 ? (
        <EmptyPage
          icon={<FilterIcon />}
          title={<Trans>No funnels yet</Trans>}
          text={
            !canManage ? (
              <Trans>Owners and admins make funnels from goals. They show up here with each step’s drop-off.</Trans>
            ) : few ? (
              <Trans>A funnel is made of two to eight goals in a row. Make at least two goals first.</Trans>
            ) : (
              <Trans>
                A funnel shows how many visitors go from one goal to the next within a visit, and where they leave.
              </Trans>
            )
          }
          action={
            canManage && few ? (
              <LinkButton variant="outline" to={`/analytics/${property.id}/goals`}>
                <Trans>Go to goals</Trans>
              </LinkButton>
            ) : (
              add
            )
          }
        />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-6">
          {shown && (
            <Card>
              <CardBody className="pt-3.5">
                <Funnel key={shown.id} funnel={shown} goals={goals.data} onBack={() => open()} />
              </CardBody>
            </Card>
          )}
          <aside className="flex min-w-0 flex-col gap-5 text-sm max-lg:border-t max-lg:pt-5">
            <section className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2 pb-1">
                <h2 className="font-medium">
                  <Trans>All funnels</Trans>
                </h2>
                {canManage && !few && (
                  <Button variant="ghost" size="sm" onClick={() => setCreating(true)}>
                    <PlusIcon data-icon="inline-start" />
                    <Trans>New funnel</Trans>
                  </Button>
                )}
              </div>
              <ul aria-label={t`Funnels`} className="flex flex-col gap-0.5">
                {list.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      aria-current={f.id === shown?.id ? "true" : undefined}
                      onClick={() => open(f.id)}
                      className={cn(
                        "relative flex w-full flex-col rounded-md px-2 py-1.5 text-start outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                        f.id === shown?.id && "bg-muted font-medium"
                      )}
                    >
                      {f.id === shown?.id && (
                        <span aria-hidden className="absolute inset-y-1.5 -start-2 w-1 rounded-full bg-primary" />
                      )}
                      <span className="truncate">{f.name}</span>
                      <span className="text-xs font-normal text-muted-foreground">
                        <Plural value={f.steps.length} one="# step" other="# steps" />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            {shown && (
              <section className="flex flex-col gap-2 border-t pt-5">
                <h2 className="font-medium">
                  <Trans>Steps</Trans>
                </h2>
                <ol className="flex list-decimal flex-col gap-1.5 ps-5">
                  {shown.steps.map((id) => {
                    const g = byId.get(id)
                    return (
                      <li key={id}>
                        <span className="font-medium">{g?.name ?? "–"}</span>
                        {g && (
                          <span className="block text-xs text-muted-foreground" dir="auto">
                            {describe(g)}
                          </span>
                        )}
                      </li>
                    )
                  })}
                </ol>
                <LinkButton
                  variant="link"
                  size="sm"
                  className="self-start px-0 text-primary"
                  to={`/analytics/${property.id}/goals`}
                >
                  <Trans>Go to goals</Trans>
                </LinkButton>
              </section>
            )}
            <section className="flex flex-col gap-2 border-t pt-5 text-[13px] text-muted-foreground">
              <h2 className="text-sm font-medium text-foreground">
                <Trans>When deleted</Trans>
              </h2>
              <p>
                <Trans>The goals of a deleted funnel stay; only this report goes.</Trans>
              </p>
            </section>
          </aside>
        </div>
      )}
      {creating && <FunnelDialog goals={goals.data} onClose={() => setCreating(false)} onSaved={(f) => open(f.id)} />}
    </section>
  )
}
