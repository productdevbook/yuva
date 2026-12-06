import { Trans, useLingui } from "@lingui/react/macro"
import { FilterIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { useSearchParams } from "react-router"

import { BackButton } from "@/components/BackButton"
import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SelectList } from "@/components/SelectList"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { offersPersistent, useCurrentProperty } from "@/features/analytics/current"
import { FunnelDialog } from "@/features/analytics/FunnelDialog"
import { FunnelProblem, FunnelReport } from "@/features/analytics/FunnelReport"
import { useDeleteFunnel, useFunnelReport, useFunnels, useGoals, type FunnelRange } from "@/features/analytics/queries"
import { useView } from "@/features/analytics/state"
import type { AnalyticsFunnel, AnalyticsGoal, AnalyticsRange } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useSession } from "@/lib/session"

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
      {onBack && (
        <BackButton onClick={onBack}>
          <Trans>All funnels</Trans>
        </BackButton>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="me-auto text-lg font-semibold">{funnel.name}</h2>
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
  const funnels = useFunnels(property.id)
  const goals = useGoals(property.id)
  const remove = useDeleteFunnel(property.id)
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
  const names = new Map(goals.data.map((g) => [g.id, g.name]))
  const asked = list.find((f) => f.id === params.get("funnel"))
  if (asked) return <Funnel key={asked.id} funnel={asked} goals={goals.data} onBack={() => open()} />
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
        <>
          {add}
          <SelectList
            label={t`Funnels`}
            onOpen={open}
            remove={
              canManage
                ? { description: <Trans>Their goals stay.</Trans>, run: (id) => remove.mutateAsync(id) }
                : undefined
            }
            rows={list.map((f) => ({
              id: f.id,
              name: f.name,
              text: f.steps.map((id) => names.get(id) ?? "–").join(" → "),
            }))}
          />
        </>
      )}
      {creating && <FunnelDialog goals={goals.data} onClose={() => setCreating(false)} onSaved={(f) => open(f.id)} />}
    </section>
  )
}
