import { Trans, useLingui } from "@lingui/react/macro"
import { MailIcon } from "lucide-react"
import { useQueries } from "@tanstack/react-query"
import { useState } from "react"

import { LinkButton } from "@/components/LinkButton"
import { Page } from "@/components/Page"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Box } from "@/features/broadcasts/Box"
import { useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { CampaignNav, SENDERS } from "@/features/broadcasts/CampaignNav"
import { deliverabilityQuery } from "@/features/broadcasts/deliverability"
import { sentOnes } from "@/features/broadcasts/LastSent"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import { Daily, SendingStatus } from "@/features/broadcasts/sending/Daily"
import { DomainTable } from "@/features/broadcasts/sending/DomainTable"
import { FixFirst, useIssues } from "@/features/broadcasts/sending/FixFirst"
import { BroadcastRates } from "@/features/broadcasts/sending/Rates"
import { useSenderRows } from "@/features/broadcasts/sending/senders"
import { useScoped } from "@/features/broadcasts/useScoped"
import { usePageActions } from "@/lib/pageActions"
import { useProductInbox } from "@/lib/products"
import { useSession } from "@/lib/session"

const MONTH_MS = 30 * 86_400_000

export function DeliverabilityPage() {
  const { t } = useLingui()
  const num = useNumber()
  const percent = usePercent()
  const at = useScoped()
  const { workspaceId: ws, membership } = useSession()
  const inbox = useProductInbox()
  const all = useSenderRows()
  const rows = all?.filter((r) => !inbox || r.product.id === inbox)
  const checks = useQueries({ queries: (rows ?? []).map((r) => deliverabilityQuery(ws, r.channel?.id)) })
  const broadcasts = useBroadcasts(inbox, undefined, "once").data?.pages.flatMap((p) => p.items) ?? []
  const paused = useBroadcasts(inbox, ["paused"]).data?.pages.flatMap((p) => p.items) ?? []
  const issues = useIssues(
    rows ?? [],
    checks.map((c) => c.data),
    paused
  )
  const [now] = useState(() => Date.now())
  const recent = sentOnes(broadcasts).filter((b) => now - Date.parse(b.finished_at ?? b.updated_at) < MONTH_MS)
  const total = recent.reduce((n, b) => n + b.counts.sent, 0)
  const bounced = recent.reduce((n, b) => n + b.counts.bounced, 0)
  const complained = recent.reduce((n, b) => n + b.counts.complained, 0)
  const ws30 = membership.workspace.broadcasts
  usePageActions({ title: t`Deliverability`, actions: [] })
  const sent = num(total)
  const bounces = percent(total ? bounced / total : 0)
  const complaints = percent(total ? complained / total : 0)
  return (
    <Page
      title={t`Campaigns`}
      heading={t`Deliverability`}
      tabs={<CampaignNav />}
      actions={
        <LinkButton variant="outline" to={at(SENDERS)}>
          <MailIcon data-icon="inline-start" />
          <Trans>Senders</Trans>
        </LinkButton>
      }
    >
      {total > 0 && (
        <p className="-mt-2 text-sm text-muted-foreground lg:-mt-4">
          <Trans>
            In the last 30 days broadcasts sent <strong className="text-foreground">{sent}</strong> e-mails; bounces{" "}
            <strong className="text-foreground">{bounces}</strong>, spam complaints{" "}
            <strong className="text-foreground">{complaints}</strong>.
          </Trans>
        </p>
      )}
      {!rows ? (
        <RowSkeletons />
      ) : (
        <>
          <FixFirst issues={issues} />
          <DomainTable rows={rows} />
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
            {recent.length > 0 && (
              <Box
                title={<Trans>Rates per broadcast</Trans>}
                foot={<Trans>Yuva counts clicks and replies. It does not track opens.</Trans>}
              >
                <p className="px-4 pt-3 text-sm text-muted-foreground">
                  <Trans>A broadcast pauses itself when 5% of its mail bounces or 0.3% is reported as spam.</Trans>
                </p>
                <ul className="flex flex-col divide-y">
                  {recent.slice(0, 3).map((b) => (
                    <li key={b.id} className="p-4">
                      <BroadcastRates b={b} />
                    </li>
                  ))}
                </ul>
              </Box>
            )}
            {ws30 && (
              <Box
                title={<Trans>Daily sending</Trans>}
                foot={
                  <span>
                    <Trans>Broadcasts:</Trans> <SendingStatus broadcasts={ws30} />
                  </span>
                }
              >
                <div className="p-4">
                  <Daily broadcasts={ws30} />
                </div>
              </Box>
            )}
          </div>
        </>
      )}
    </Page>
  )
}
