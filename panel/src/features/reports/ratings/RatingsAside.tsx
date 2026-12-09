import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ArrowRightIcon, InfoIcon, PackageIcon, ThumbsDownIcon, ThumbsUpIcon, UsersIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { useReport } from "@/features/reports/data"
import { ratingShare } from "@/features/reports/figures"
import type { ReportPeriod } from "@/features/reports/period"
import { Marked } from "@/features/reports/targets/Marked"
import { goalOf } from "@/features/reports/targets/targets"
import { useProducts } from "@/lib/products"
import { memberName, isSupport, useMemberMap } from "@/lib/workspace"

function Heading({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 text-sm font-medium [&_svg]:size-4 [&_svg]:text-muted-foreground">
      {icon}
      {children}
    </h2>
  )
}

function Preview() {
  return (
    <div aria-hidden className="flex flex-col gap-2 rounded-lg border bg-band p-3 text-[13px]">
      <span className="text-muted-foreground">
        <Trans>What the customer sees</Trans>
      </span>
      <div className="flex flex-col items-center gap-2 rounded-md border bg-background p-3">
        <span className="text-xs text-muted-foreground">
          <Trans>Conversation closed</Trans>
        </span>
        <span className="font-medium">
          <Trans>How did we do?</Trans>
        </span>
        <span className="flex gap-2 [&>span]:grid [&>span]:size-8 [&>span]:place-items-center [&>span]:rounded-full [&>span]:border [&_svg]:size-4">
          <span className="text-chart-1">
            <ThumbsUpIcon />
          </span>
          <span className="text-muted-foreground">
            <ThumbsDownIcon />
          </span>
        </span>
        <span className="w-full rounded-md border px-2 py-1.5 text-xs text-muted-foreground">
          <Trans>Anything you would like to add? (optional)</Trans>
        </span>
      </div>
    </div>
  )
}

export function RatingsAside({ period }: { period: ReportPeriod }) {
  const { i18n } = useLingui()
  const products = (useProducts() ?? []).filter((p) => isSupport(p.inbox))
  const asking = products.filter((p) => p.inbox.ask_for_rating)
  const off = products.filter((p) => !p.inbox.ask_for_rating)
  const members = useMemberMap()
  const report = useReport({ ...period.query, group_by: "member" }, period.valid)
  const goal = goalOf(useReport(period.query, period.valid).data?.targets, "good_rating_share")
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const lowest = (report.data?.groups ?? [])
    .flatMap((g) => {
      const share = ratingShare(g.totals)
      const member = g.key ? members.get(g.key) : undefined
      const rated = (g.totals.ratings?.good ?? 0) + (g.totals.ratings?.bad ?? 0)
      const low =
        goal === undefined ? share !== undefined && share < 1 && rated >= 3 : share !== undefined && share < goal
      return share !== undefined && low && member ? [{ key: g.key!, name: memberName(member), share, rated }] : []
    })
    .toSorted((a, b) => a.share - b.share)
    .slice(0, 3)
  const offNames = off.map((p) => p.inbox.name).join(", ")
  return (
    <>
      <section className="flex flex-col gap-2 text-[13px]">
        <Heading icon={<ThumbsUpIcon />}>
          <Trans>How it is asked</Trans>
        </Heading>
        <p className="text-muted-foreground">
          <Trans>
            When a conversation is closed the customer gives a thumb up or down and can write a comment. E-mail
            customers get a short e-mail with two links.
          </Trans>
        </p>
        <Preview />
      </section>
      {products.length > 0 && (
        <section className="flex flex-col gap-2 border-t pt-5 text-[13px]">
          <Heading icon={<PackageIcon />}>
            <Trans>In products</Trans>
          </Heading>
          <p className="text-muted-foreground">
            <Plural
              value={asking.length}
              one="# product asks for a rating when a conversation is closed."
              other="# products ask for a rating when a conversation is closed."
            />{" "}
            {off.length > 0 && <Trans>It is off in {offNames}; no ratings come in there.</Trans>}
          </p>
        </section>
      )}
      {lowest.length > 0 && (
        <section className="flex flex-col gap-2 border-t pt-5 text-[13px]">
          <Heading icon={<UsersIcon />}>
            {goal === undefined ? <Trans>Lowest among members</Trans> : <Trans>Members under target</Trans>}
          </Heading>
          <ul className="flex flex-col gap-2">
            {lowest.map((m) => (
              <li key={m.key} className="flex items-baseline justify-between gap-3">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm">{m.name}</span>
                  <span className="text-muted-foreground">
                    <Plural value={m.rated} one="# rating" other="# ratings" />
                  </span>
                </span>
                <span className="font-medium tabular-nums">
                  <Marked missed={goal !== undefined}>{percent.format(m.share)}</Marked>
                </span>
              </li>
            ))}
          </ul>
          <LinkButton variant="link" size="sm" className="self-start px-0 text-primary" to="/reports/team">
            <Trans>Team performance</Trans>
            <ArrowRightIcon data-icon="inline-end" />
          </LinkButton>
        </section>
      )}
      <section className="flex flex-col gap-2 border-t pt-5 text-[13px] text-muted-foreground">
        <Heading icon={<InfoIcon />}>
          <Trans>How it counts</Trans>
        </Heading>
        <p>
          <Trans>
            A rating counts for the conversation’s product and the member it was assigned to. Only conversations closed
            after a product started asking can be rated.
          </Trans>
        </p>
      </section>
    </>
  )
}
