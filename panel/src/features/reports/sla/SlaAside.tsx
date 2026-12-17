import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowRightIcon, BellIcon, ClockAlertIcon, ClockIcon, InfoIcon } from "lucide-react"
import { useQuery } from "@tanstack/react-query"
import { Fragment } from "react"
import { Link } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import { useReport } from "@/features/reports/data"
import { slaCounts } from "@/features/reports/figures"
import type { ReportPeriod } from "@/features/reports/period"
import { api, unwrap, type SlaState } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useSlaPolicies } from "@/lib/workspace"

function useOpenCount(state: SlaState, product: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.stats(ws), "sla-now", state, product],
    queryFn: () =>
      unwrap(
        api.GET("/v1/conversations", {
          params: {
            query: {
              status: ["open", "pending"],
              sla_state: [state],
              product_inbox_id: product || undefined,
              limit: 100,
            },
          },
        })
      ).then((r) => ({ n: r.items.length, more: !!r.next_cursor })),
    staleTime: 60_000,
  })
}

function Heading({ icon, children, end }: { icon: React.ReactNode; children: React.ReactNode; end?: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 text-sm font-medium [&_svg]:size-4 [&_svg]:text-muted-foreground">
      {icon}
      <span className="flex-1">{children}</span>
      {end}
    </h2>
  )
}

export function SlaAside({ period }: { period: ReportPeriod }) {
  const { i18n } = useLingui()
  const { canManage } = useSession()
  const policies = (useSlaPolicies().data ?? []).toSorted((a, b) => a.position - b.position)
  const breached = useOpenCount("breached", period.product).data
  const soon = useOpenCount("due_soon", period.product).data
  const number = new Intl.NumberFormat(i18n.locale)
  const count = (x?: { n: number; more: boolean }) => (x ? `${number.format(x.n)}${x.more ? "+" : ""}` : "…")
  const minutes = (m?: number) =>
    m === undefined
      ? undefined
      : new Intl.NumberFormat(i18n.locale, {
          style: "unit",
          unit: m >= 60 ? "hour" : "minute",
          unitDisplay: "short",
        }).format(m >= 60 ? Math.round((m / 60) * 10) / 10 : m)
  const byPolicy = useReport({ ...period.query, group_by: ["sla_policy"], metrics: ["sla"] }, period.valid).data?.groups
  const outcome = (id: string) => slaCounts(byPolicy?.find((g) => g.key === id)?.totals)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const breachedN = count(breached)
  const soonN = count(soon)
  return (
    <>
      <section className="flex flex-col gap-2">
        <Heading icon={<ClockIcon />}>
          <Trans>Right now</Trans>
        </Heading>
        <Link to="/inbox?view=all&sla_state=breached" className="flex items-center gap-2 text-sm hover:underline">
          <ClockAlertIcon className="size-4 text-late" />
          <Trans>{breachedN} open conversations over their time</Trans>
        </Link>
        <Link to="/inbox?view=all&sla_state=due_soon" className="flex items-center gap-2 text-sm hover:underline">
          <ClockIcon className="size-4 text-warn" />
          <Trans>{soonN} close to their time</Trans>
        </Link>
      </section>
      {policies.length > 0 && (
        <section className="flex flex-col gap-2 border-t pt-5">
          <Heading
            icon={<ClockIcon />}
            end={
              canManage && (
                <Link to="/settings/sla" className="text-xs font-normal text-muted-foreground hover:underline">
                  <Trans>Edit</Trans>
                </Link>
              )
            }
          >
            <Trans>Policies</Trans>
          </Heading>
          <ol className="flex flex-col gap-3">
            {policies.map((p, i) => {
              const first = minutes(p.first_reply_minutes)
              const next = minutes(p.next_reply_minutes)
              const done = minutes(p.resolution_minutes)
              const { met, breached: missed } = outcome(p.id)
              const metN = number.format(met)
              const missedN = number.format(missed)
              return (
                <li key={p.id} className="flex gap-2.5 text-sm">
                  <span className="grid size-5 shrink-0 place-items-center rounded border text-xs text-muted-foreground tabular-nums">
                    {i + 1}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center gap-2 font-medium">
                      <span className="flex-1 truncate">{p.name}</span>
                      {met + missed > 0 && (
                        <span className={missed > met ? "text-late tabular-nums" : "tabular-nums"}>
                          {percent.format(met / (met + missed))}
                        </span>
                      )}
                      {!p.enabled && (
                        <span className="rounded-full border px-1.5 text-xs font-normal text-muted-foreground">
                          <Trans>Off</Trans>
                        </span>
                      )}
                    </span>
                    <span className="text-[13px] text-muted-foreground">
                      {[
                        first && (
                          <Fragment key="f">
                            <Trans>first reply {first}</Trans>
                          </Fragment>
                        ),
                        next && (
                          <Fragment key="n">
                            <Trans>next reply {next}</Trans>
                          </Fragment>
                        ),
                        done && (
                          <Fragment key="d">
                            <Trans>resolution {done}</Trans>
                          </Fragment>
                        ),
                      ]
                        .filter(Boolean)
                        .flatMap((x, n) => (n ? [", ", x] : [x]))}
                    </span>
                    {met + missed > 0 && (
                      <span className="text-[13px] text-muted-foreground">
                        <Trans>
                          {metN} met, {missedN} breached
                        </Trans>
                      </span>
                    )}
                  </span>
                </li>
              )
            })}
          </ol>
        </section>
      )}
      <section className="flex flex-col gap-2 border-t pt-5 text-[13px] text-muted-foreground">
        <Heading icon={<InfoIcon />}>
          <Trans>How it counts</Trans>
        </Heading>
        <p>
          <Trans>
            Targets count in the inbox’s working hours. The clock stops while a conversation is pending or snoozed and
            goes on with the time that was left when it opens again.
          </Trans>
        </p>
        <p>
          <Trans>
            The first enabled policy that matches a conversation applies; a target that was met or breached does not
            change afterwards.
          </Trans>
        </p>
      </section>
      <section className="flex flex-col gap-2 border-t pt-5 text-[13px] text-muted-foreground">
        <Heading icon={<BellIcon />}>
          <Trans>Notifications</Trans>
        </Heading>
        <p>
          <Trans>
            Before a target runs out a warning goes out, and when it is breached a notice: to the assigned member, or to
            their team when nobody is assigned.
          </Trans>
        </p>
        <LinkButton variant="link" size="sm" className="self-start px-0 text-primary" to="/settings/notifications">
          <Trans>Notification settings</Trans>
          <ArrowRightIcon data-icon="inline-end" />
        </LinkButton>
      </section>
    </>
  )
}
