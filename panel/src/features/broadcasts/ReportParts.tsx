import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "react-router"

import { DataTable, type Column } from "@/components/DataTable"
import { PersonAvatar } from "@/components/PersonAvatar"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import type { Broadcast, BroadcastReport } from "@/lib/api"
import { formatRelative, useLanguageName } from "@/lib/format"

export function Part({
  title,
  text,
  children,
}: {
  title: React.ReactNode
  text?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold">{title}</h2>
        {text && <p className="text-sm text-muted-foreground">{text}</p>}
      </div>
      {children}
    </section>
  )
}

export function Replies({ report }: { report: BroadcastReport }) {
  const { t, i18n } = useLingui()
  if (report.replies.length === 0) return null
  return (
    <Part
      title={<Trans>Replies</Trans>}
      text={<Trans>Each reply is a conversation in the inbox. The first 50 are listed here.</Trans>}
    >
      <ul className="flex flex-col divide-y">
        {report.replies.map((r) => {
          const name = r.contact.name || t`Unnamed contact`
          return (
            <li key={r.conversation_id}>
              <Link
                to={`/inbox/${r.conversation_id}`}
                className="flex items-center gap-3 rounded-md py-2 text-sm outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <PersonAvatar name={name} />
                <span className="min-w-0 flex-1 truncate" dir="auto">
                  {name}
                </span>
                <span className="text-muted-foreground">{formatRelative(r.at, i18n.locale)}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </Part>
  )
}

type LocaleRow = NonNullable<BroadcastReport["locales"]>[number]

export function ByLanguage({ b, report }: { b: Broadcast; report: BroadcastReport }) {
  const { t } = useLingui()
  const num = useNumber()
  const percent = usePercent()
  const language = useLanguageName()
  const rows = report.locales ?? []
  if (rows.length < 2) return null
  const share = (key: "bounced" | "unsubscribed" | "replied" | "clicked", head: string, from?: "sm" | "md") => ({
    key,
    head,
    from,
    cell: (l: LocaleRow) => (
      <>
        {num(l.counts[key])}
        {l.counts.sent > 0 && l.counts[key] > 0 && (
          <span className="ms-2 text-muted-foreground">{percent(l.rates[key])}</span>
        )}
      </>
    ),
  })
  const columns: Column<LocaleRow>[] = [
    { key: "language", head: t`Language`, text: true, cell: (l) => language(l.locale) },
    { key: "sent", head: t`Sent`, cell: (l) => num(l.counts.sent) },
    share("replied", t`Replied`),
    ...(b.click_tracking ? [share("clicked", t`Clicked`, "sm")] : []),
    share("unsubscribed", t`Unsubscribed`, "md"),
    share("bounced", t`Bounced`, "md"),
  ]
  return (
    <Part
      title={<Trans>By language</Trans>}
      text={<Trans>Each recipient counts under the version of the design they got.</Trans>}
    >
      <DataTable label={t`Figures by language`} columns={columns} rows={rows} rowKey={(l) => l.locale} />
    </Part>
  )
}

export function Links({ report }: { report: BroadcastReport }) {
  const { t } = useLingui()
  const num = useNumber()
  return (
    <Part
      title={<Trans>Links</Trans>}
      text={
        <Trans>
          People who opened each link at least once. Scanner clicks are left out, so this is a close estimate.
        </Trans>
      }
    >
      <DataTable
        label={t`Links`}
        rows={report.links ?? []}
        rowKey={(l) => l.url}
        empty={<Trans>Nobody opened a link yet.</Trans>}
        columns={[
          {
            key: "url",
            head: t`Link`,
            text: true,
            cell: (l) => (
              <a
                href={l.url}
                target="_blank"
                rel="noreferrer noopener"
                dir="ltr"
                title={l.url}
                className="underline-offset-4 hover:underline"
              >
                {l.url}
              </a>
            ),
          },
          { key: "clicks", head: t`People`, cell: (l) => num(l.clicks) },
        ]}
      />
    </Part>
  )
}

export function CampaignVisits({ b, report }: { b: Broadcast; report: BroadcastReport }) {
  const { t } = useLingui()
  const num = useNumber()
  const visits = report.campaign_visits ?? []
  const [today] = useState(() => new Date().toISOString().slice(0, 10))
  if (!b.utm || visits.length === 0) return null
  const campaign = b.utm_campaign
  const filter = new URLSearchParams([["f", `utm_campaign:is:${campaign}`]])
  const from = b.started_at?.slice(0, 10)
  if (from && today >= from) filter.set("period", `custom:${from},${today}`)
  return (
    <Part
      title={<Trans>Visits from this campaign</Trans>}
      text={
        <Trans>
          Visits to your sites with utm_campaign={campaign} since sending started, counted by Analytics without cookies.
        </Trans>
      }
    >
      <DataTable
        label={t`Visits from this campaign`}
        rows={visits}
        rowKey={(v) => v.property_id}
        columns={[
          {
            key: "site",
            head: t`Site`,
            text: true,
            cell: (v) => (
              <Link
                to={`/analytics/${v.property_id}/sources?${filter}`}
                className="font-medium underline-offset-4 hover:underline"
              >
                {v.property_name}
              </Link>
            ),
          },
          { key: "visitors", head: t`Visitors`, cell: (v) => num(v.visitors) },
          { key: "visits", head: t`Visits`, from: "sm", cell: (v) => num(v.visits) },
          { key: "pageviews", head: t`Pageviews`, from: "sm", cell: (v) => num(v.pageviews) },
        ]}
      />
    </Part>
  )
}
