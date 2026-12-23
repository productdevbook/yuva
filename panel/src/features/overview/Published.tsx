import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { scoped } from "@/app/places"
import { Box } from "@/components/Box"
import { Pill, type PillTone } from "@/components/Pill"
import { useChangelogs } from "@/features/changelog/queries"
import { useHelpCenters } from "@/features/help/centerQueries"
import type { Home } from "@/features/overview/data"
import type { components } from "@/lib/schema.gen"

type State = components["schemas"]["StatusComponentStateValue"]

const TONE: Record<State, PillTone> = {
  operational: "good",
  degraded: "warn",
  partial_outage: "bad",
  major_outage: "bad",
  maintenance: "info",
}

function useStateText(): Record<State, string> {
  const { t } = useLingui()
  return {
    operational: t`Operational`,
    degraded: t`Degraded performance`,
    partial_outage: t`Partial outage`,
    major_outage: t`Major outage`,
    maintenance: t`Under maintenance`,
  }
}

function Item({
  to,
  lead,
  title,
  sub,
}: {
  to: string
  lead?: React.ReactNode
  title: React.ReactNode
  sub?: React.ReactNode
}) {
  return (
    <Link
      to={to}
      className="flex min-h-[52px] items-center gap-3 border-t px-4 py-2 outline-none first:border-t-0 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      {lead}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{title}</span>
        {sub && <span className="truncate text-[13px] text-ink-quiet">{sub}</span>}
      </span>
    </Link>
  )
}

export function Published({ home, productId = "" }: { home: Home; productId?: string }) {
  const { t } = useLingui()
  const stateText = useStateText()
  const mine = <T extends { inbox_id: string }>(items: T[]) =>
    productId ? items.filter((i) => i.inbox_id === productId) : items
  const centers = mine(useHelpCenters().data ?? [])
  const changelogs = mine(useChangelogs().data ?? [])
  const pages = mine(home.status_pages).filter((p) => p.published && p.components.length > 0)
  const articles = centers.reduce((n, c) => n + c.counts.published_articles, 0)
  const ideas = mine(home.ideas ?? []).length
  return (
    <Box label={t`Public pages`} title={<Trans>Public pages</Trans>}>
      {pages.map((p) => {
        const down = p.components.filter((c) => c.state !== "operational")
        return (
          <Item
            key={p.id}
            to={`/status-pages/${p.id}`}
            lead={<Pill tone={TONE[p.state]}>{stateText[p.state]}</Pill>}
            title={p.name}
            sub={down.map((c) => `${c.name}: ${stateText[c.state]}`).join(" · ") || undefined}
          />
        )
      })}
      <Item
        to={scoped("/knowledge", productId)}
        title={t`Help center`}
        sub={
          centers.length ? (
            <Plural value={articles} _0="No articles yet" one="# article" other="# articles" />
          ) : (
            <Trans>Set up</Trans>
          )
        }
      />
      <Item
        to={scoped("/updates", productId)}
        title={t`Updates`}
        sub={changelogs.length ? undefined : <Trans>Set up</Trans>}
      />
      <Item
        to={scoped("/board", productId)}
        title={t`Roadmap`}
        sub={ideas ? <Plural value={ideas} one="# idea" other="# ideas" /> : <Trans>Collect ideas</Trans>}
      />
      {pages.length === 0 && <Item to={scoped("/status", productId)} title={t`Status`} sub={<Trans>Set up</Trans>} />}
      <Item to={scoped("/docs", productId)} title={t`Docs`} />
    </Box>
  )
}
