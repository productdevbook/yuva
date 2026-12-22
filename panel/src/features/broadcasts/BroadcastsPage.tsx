import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { MegaphoneIcon } from "lucide-react"

import { BroadcastListPage } from "@/features/broadcasts/BroadcastListPage"
import { LastSent } from "@/features/broadcasts/LastSent"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import { Queue } from "@/features/broadcasts/Queue"
import { SendingSummary } from "@/features/broadcasts/sending/SendingSummary"
import { inView, VIEWS, whenOf, type BroadcastView } from "@/features/broadcasts/state"
import type { Broadcast } from "@/lib/api"
import { formatDateTime, formatShort } from "@/lib/format"
import { useSession } from "@/lib/session"

function About({ b }: { b: Broadcast }) {
  const { t } = useLingui()
  return b.subject || t`No subject yet`
}

function Dash() {
  return <span className="text-ink-quiet">–</span>
}

export function BroadcastsPage() {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const percent = usePercent()
  const names: Record<BroadcastView, string> = {
    all: t`All`,
    drafts: t`Drafts`,
    approval: t`Awaiting sign-off`,
    scheduled: t`Scheduled`,
    sending: t`Sending`,
    sent: t({ message: "Sent", context: "broadcast state" }),
  }
  const signoffOn = !!useSession().membership.workspace.broadcasts?.require_signoff
  const sent = (b: Broadcast) => b.counts.sent > 0
  return (
    <BroadcastListPage
      kind="once"
      label={t`Broadcasts`}
      head={t`Broadcast`}
      create={t`New broadcast`}
      search={t`Search broadcasts`}
      intro={t`One-off e-mails to your lists. Yuva counts clicks and replies; it does not track opens.`}
      unit={(n) => plural(n, { one: "# broadcast", other: "# broadcasts" })}
      empty={{ icon: <MegaphoneIcon />, title: <Trans>No broadcasts yet</Trans> }}
      views={VIEWS.filter((v) => v !== "approval" || signoffOn).map((v) => [v, names[v]])}
      matches={inView}
      about={About}
      above={(items) => <Queue items={items} />}
      below={(items) => (
        <>
          <LastSent items={items} />
          <SendingSummary />
        </>
      )}
      figures={[
        {
          key: "people",
          head: t`Recipients`,
          width: "minmax(80px,0.7fr)",
          num: true,
          phone: false,
          cell: (b) => (b.counts.recipients > 0 ? num(b.counts.recipients) : <Dash />),
        },
        {
          key: "clicks",
          head: t`Clicked`,
          width: "minmax(104px,0.8fr)",
          num: true,
          from: "md",
          cell: (b) =>
            !sent(b) ? (
              <Dash />
            ) : b.click_tracking ? (
              <span title={t`Yuva counts clicks and replies. It does not track opens.`}>
                {num(b.counts.clicked)}{" "}
                <span className="text-xs text-ink-quiet">{percent(b.counts.clicked / b.counts.sent)}</span>
              </span>
            ) : (
              <span className="text-ink-quiet">{t`off`}</span>
            ),
        },
        {
          key: "replies",
          head: t`Replied`,
          width: "minmax(64px,0.5fr)",
          num: true,
          from: "md",
          phone: false,
          cell: (b) => (sent(b) ? num(b.counts.replied) : <Dash />),
        },
        {
          key: "when",
          head: t`Date`,
          width: "minmax(120px,1fr)",
          cell: (b) => {
            const at = whenOf(b)
            return (
              at && (
                <time dateTime={at} title={formatDateTime(at, i18n.locale)} className="whitespace-nowrap">
                  {formatShort(at, i18n.locale)}
                </time>
              )
            )
          },
        },
      ]}
    />
  )
}
