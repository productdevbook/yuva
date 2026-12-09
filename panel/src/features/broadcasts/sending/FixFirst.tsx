import { Trans, useLingui } from "@lingui/react/macro"
import { CircleAlertIcon } from "lucide-react"

import { CopyValue } from "@/components/CopyValue"
import { LinkButton } from "@/components/LinkButton"
import { Box } from "@/features/broadcasts/Box"
import { SENDERS } from "@/features/broadcasts/CampaignNav"
import { broadcastLink } from "@/features/broadcasts/link"
import { useSenderText } from "@/features/broadcasts/sender"
import type { SenderRow } from "@/features/broadcasts/sending/senders"
import { useScoped } from "@/features/broadcasts/useScoped"
import { useEnumText } from "@/lib/enums"
import type { Broadcast, DeliverabilityCheck } from "@/lib/api"

export type Issue = { key: string; title: React.ReactNode; text?: React.ReactNode; action?: React.ReactNode }

export function useIssues(
  rows: SenderRow[],
  checks: (DeliverabilityCheck | null | undefined)[],
  paused: Broadcast[]
): Issue[] {
  const { t } = useLingui()
  const at = useScoped()
  const senderText = useSenderText()
  const text = useEnumText()
  const issues: Issue[] = []
  for (const r of rows) {
    const product = r.product.inbox.name
    if (r.status === "no_channel")
      issues.push({
        key: `${r.product.id}-channel`,
        title: <Trans>{product} has no e-mail channel to send from</Trans>,
        action: <Fix to={at(SENDERS)} />,
      })
    else if (r.status === "no_smtp" || r.status === "no_from") {
      const name = r.channel?.name ?? ""
      const problem = senderText[r.status]
      issues.push({
        key: `${r.product.id}-smtp`,
        title: (
          <Trans>
            {name}: {problem}
          </Trans>
        ),
        text: <Trans>Broadcasts and confirmation mails from {product} cannot go out until it is fixed.</Trans>,
        action: <Fix to={at(SENDERS)} />,
      })
    } else if (r.status === "no_footer")
      issues.push({
        key: `${r.product.id}-footer`,
        title: <Trans>{product} has no sender details for the footer</Trans>,
        text: <Trans>The law asks every broadcast to say who sends it; Yuva sends none without it.</Trans>,
        action: <Fix to={at(SENDERS)} />,
      })
  }
  rows.forEach((r, i) => {
    const c = checks[i]
    if (!c || !r.channel || c.dmarc.record) return
    const domain = c.domain
    issues.push({
      key: `${r.channel.id}-dmarc`,
      title: <Trans>{domain} has no DMARC record</Trans>,
      text: (
        <span className="flex flex-col gap-2">
          <Trans>Until it has one, some mail servers trust mail from this domain less.</Trans>
          <span className="flex flex-wrap items-center gap-2 rounded-md border bg-background px-2 py-1 font-mono text-xs">
            <span>_dmarc.{domain} TXT</span>
            <CopyValue value={`v=DMARC1; p=none; rua=mailto:dmarc@${domain}`} />
          </span>
        </span>
      ),
    })
  })
  for (const b of paused) {
    if (b.pause_reason !== "bounce_rate" && b.pause_reason !== "complaint_rate") continue
    const name = b.name
    issues.push({
      key: b.id,
      title: <Trans>{name} paused itself</Trans>,
      text: text.pauseReason[b.pause_reason],
      action: (
        <LinkButton variant="outline" size="sm" to={at(broadcastLink(b.id))}>
          {t`Review`}
        </LinkButton>
      ),
    })
  }
  return issues
}

function Fix({ to }: { to: string }) {
  return (
    <LinkButton size="sm" to={to}>
      <Trans>Fix</Trans>
    </LinkButton>
  )
}

export function FixFirst({ issues }: { issues: Issue[] }) {
  if (issues.length === 0) return null
  return (
    <Box tone="warn" className="bg-warn/5">
      <div className="flex items-start gap-3 px-4 pt-4">
        <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-warn" />
        <div className="flex flex-col">
          <h2 className="font-medium">
            <Trans>Fix these first</Trans>
          </h2>
          <p className="text-sm text-muted-foreground">
            <Trans>Starting with what matters most.</Trans>
          </p>
        </div>
      </div>
      <ol className="flex flex-col divide-y px-4 pb-2">
        {issues.map((it, i) => (
          <li key={it.key} className="flex flex-wrap items-start gap-3 py-3 text-sm">
            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-warn/15 text-xs font-medium text-warn">
              {i + 1}
            </span>
            <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
              <span className="font-medium">{it.title}</span>
              {it.text && <span className="text-muted-foreground">{it.text}</span>}
            </div>
            {it.action}
          </li>
        ))}
      </ol>
    </Box>
  )
}
