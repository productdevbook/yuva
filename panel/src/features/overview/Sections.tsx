import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ChartLineIcon, GlobeIcon, InboxIcon, MegaphoneIcon, UsersIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { scoped } from "@/app/places"
import { Figure, Row, Section } from "@/features/overview/SectionParts"
import { Change } from "@/components/Change"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Spark } from "@/components/Spark"
import { Wait } from "@/components/Wait"
import { useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { useChangelogs } from "@/features/changelog/queries"
import { useContactDirectory } from "@/features/contact/queries"
import { useHelpCenters } from "@/features/help/centerQueries"
import { change, visitorsOf, type Home } from "@/features/overview/data"
import { formatRelative, formatSpan } from "@/lib/format"
import type { Product } from "@/lib/products"
import { useMinute } from "@/lib/sla"

type Scope = { home: Home; products: Product[]; productId: string }

function InboxSection({ home, productId }: Scope) {
  const { i18n } = useLingui()
  const number = new Intl.NumberFormat(i18n.locale)
  const { activity } = home
  const reply = activity.median_first_reply_seconds
  return (
    <Section icon={InboxIcon} title={<Trans>Inbox</Trans>} to={scoped("/inbox", productId)}>
      <div className="flex flex-wrap gap-x-10 gap-y-3">
        <Figure value={number.format(home.inbox.waiting)} label={<Trans>waiting</Trans>} />
        <Figure value={number.format(activity.conversations)} label={<Trans>new conversations</Trans>} />
        {reply !== undefined && (
          <Figure
            value={formatSpan(reply, i18n.locale)}
            label={<Trans>first reply</Trans>}
            delta={
              <Change
                value={Math.round((change(reply, activity.previous.median_first_reply_seconds) ?? 0) * 100) / 100}
                goodDown
              />
            }
          />
        )}
      </div>
      {home.inbox.waiting_conversations.length > 0 && (
        <div className="border-t pt-2">
          {home.inbox.waiting_conversations.slice(0, 3).map((c) => (
            <Row key={c.id} to={`/inbox/${c.id}`} label={c.subject || c.preview} value={<Wait since={c.since} />} />
          ))}
        </div>
      )}
    </Section>
  )
}

function CampaignsSection({ home, productId }: Scope) {
  const { i18n } = useLingui()
  const now = useMinute()
  const last = home.broadcasts?.last_sent
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent" })
  const drafts = useBroadcasts(productId, ["draft"], "once").data?.pages[0]?.items ?? []
  return (
    <Section icon={MegaphoneIcon} title={<Trans>Campaigns</Trans>} to={scoped("/broadcasts", productId)}>
      {last ? (
        <Row
          to={`/broadcasts/${last.id}`}
          label={last.name}
          value={
            <>
              <Plural value={last.sent} one="Sent to #" other="Sent to #" /> ·{" "}
              {formatRelative(last.sent_at, i18n.locale, now)}
            </>
          }
        />
      ) : (
        <p className="text-muted-foreground">
          <Trans>Nothing sent yet.</Trans>
        </p>
      )}
      {last && last.sent > 0 && (
        <dl className="grid grid-cols-3 divide-x rounded-md border text-sm rtl:divide-x-reverse">
          {last.click_tracking && (
            <div className="flex flex-col px-2.5 py-1.5">
              <dd className="font-medium tabular-nums">{percent.format(last.clicked / last.sent)}</dd>
              <dt className="text-xs text-muted-foreground">
                <Trans>clicked</Trans>
              </dt>
            </div>
          )}
          <div className="flex flex-col px-2.5 py-1.5">
            <dd className="font-medium tabular-nums">{number.format(last.replied)}</dd>
            <dt className="text-xs text-muted-foreground">
              <Trans>replied</Trans>
            </dt>
          </div>
          <div className="flex flex-col px-2.5 py-1.5">
            <dd className="font-medium tabular-nums">{number.format(last.sent)}</dd>
            <dt className="text-xs text-muted-foreground">
              <Trans>reached</Trans>
            </dt>
          </div>
        </dl>
      )}
      {drafts.slice(0, 2).map((d) => (
        <Row key={d.id} to={`/broadcasts/${d.id}`} label={d.name} value={<Trans>Draft</Trans>} />
      ))}
      <div className="mt-auto border-t pt-2">
        <Row to={scoped("/broadcasts/triggered", productId)} label={<Trans>Triggered</Trans>} value="→" />
        <Row to={scoped("/broadcasts/lists", productId)} label={<Trans>Lists</Trans>} value="→" />
        <Row to="/broadcasts/designs" label={<Trans>Designs</Trans>} value="→" />
      </div>
    </Section>
  )
}

function PublicSection({ home, productId }: Scope) {
  const { t } = useLingui()
  const mine = <T extends { inbox_id: string }>(items: T[]) =>
    productId ? items.filter((i) => i.inbox_id === productId) : items
  const centers = mine(useHelpCenters().data ?? [])
  const changelogs = mine(useChangelogs().data ?? [])
  const pages = mine(home.status_pages)
  const articles = centers.reduce((n, c) => n + c.counts.published_articles, 0)
  const ideas = mine(home.ideas ?? []).length
  const hidden = pages.filter((p) => !p.published).length
  return (
    <Section icon={GlobeIcon} title={<Trans>Public pages</Trans>} to={scoped("/knowledge", productId)}>
      <Row
        to={scoped("/knowledge", productId)}
        label={t`Help center`}
        value={
          centers.length ? (
            <Plural value={articles} _0="No articles yet" one="# article" other="# articles" />
          ) : (
            <Trans>Set up</Trans>
          )
        }
      />
      <Row
        to={scoped("/updates", productId)}
        label={t`Updates`}
        value={changelogs.length ? "→" : <Trans>Set up</Trans>}
      />
      <Row
        to={scoped("/board", productId)}
        label={t`Roadmap`}
        value={ideas ? <Plural value={ideas} one="# idea" other="# ideas" /> : <Trans>Collect ideas</Trans>}
      />
      <Row
        to={scoped("/status", productId)}
        label={t`Status`}
        tone={hidden ? "text-warn" : undefined}
        value={
          !pages.length ? (
            <Trans>Set up</Trans>
          ) : hidden ? (
            <Plural value={hidden} one="# not published" other="# not published" />
          ) : (
            <Trans>Published</Trans>
          )
        }
      />
      <Row to={scoped("/docs", productId)} label={t`Docs`} value="→" />
    </Section>
  )
}

export function PeopleSection({ productId }: Scope) {
  const { t, i18n } = useLingui()
  const now = useMinute()
  const people =
    useContactDirectory({ kind: "known", product_inbox_id: productId || undefined }).data?.pages[0]?.items ?? []
  return (
    <Section icon={UsersIcon} title={<Trans>People</Trans>} to={scoped("/contacts", productId)}>
      {people.length === 0 ? (
        <p className="text-muted-foreground">
          <Trans>Nobody yet. People appear when they write to you.</Trans>
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {people.slice(0, 4).map((c) => {
            const name = c.name || c.emails[0] || t`Unnamed contact`
            return (
              <li key={c.id}>
                <Link
                  to={`/contacts/${c.id}`}
                  className="-mx-2 flex items-center gap-2 rounded-md px-2 py-1 hover:bg-muted"
                >
                  <PersonAvatar name={name} size="sm" />
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {formatRelative(c.created_at, i18n.locale, now)}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Section>
  )
}

export function VisitorsSection({ home, productId }: Scope) {
  const { i18n } = useLingui()
  const own = (home.analytics?.properties ?? []).filter((p) => !productId || p.inbox_id === productId)
  const visitors = visitorsOf(own)
  const week = visitors ? visitors.days.reduce((n, d) => n + d, 0) + visitors.today : 0
  const now = own.reduce((n, p) => n + p.realtime_visitors, 0)
  return (
    <Section icon={ChartLineIcon} title={<Trans>Visitors</Trans>} to={scoped("/analytics", productId)}>
      {visitors ? (
        <>
          <div className="flex items-start justify-between gap-4">
            <Figure
              value={new Intl.NumberFormat(i18n.locale).format(week)}
              label={<Trans>visitors, last 7 days</Trans>}
            />
            {now > 0 && (
              <div className="flex flex-col items-end text-sm">
                <span className="flex items-center gap-1.5 font-medium tabular-nums">
                  <span aria-hidden className="size-2 rounded-full bg-good" />
                  {new Intl.NumberFormat(i18n.locale).format(now)}
                </span>
                <span className="text-muted-foreground">
                  <Trans>on the site now</Trans>
                </span>
              </div>
            )}
          </div>
          <Spark data={[...visitors.days, visitors.today]} area className="h-12 w-full" />
        </>
      ) : (
        <p className="text-muted-foreground">
          <Trans>See who visits your site and app, without cookies.</Trans>{" "}
          <Link to="/analytics/new" className="text-foreground underline">
            <Trans>Start measuring</Trans>
          </Link>
        </p>
      )}
    </Section>
  )
}

export function Sections({ inbox = true, ...scope }: Scope & { inbox?: boolean }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {inbox && <InboxSection {...scope} />}
      <CampaignsSection {...scope} />
      <PublicSection {...scope} />
      <PeopleSection {...scope} />
      <VisitorsSection {...scope} />
    </div>
  )
}
