import { Trans, useLingui } from "@lingui/react/macro"
import { RefreshCwIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { ProductMark } from "@/components/ProductMark"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Box, BoxTable } from "@/features/broadcasts/Box"
import { isChecking, useDeliverability } from "@/features/broadcasts/deliverability"
import { addressOf, useSenderText } from "@/features/broadcasts/sender"
import { MarkText, useMarks } from "@/features/broadcasts/sending/checks"
import type { SenderRow } from "@/features/broadcasts/sending/senders"
import { channelTabLink } from "@/features/settings/products/channelState"
import { useRunCheck } from "@/features/settings/products/deliverabilityChecks"
import type { Channel } from "@/lib/api"
import { formatShort } from "@/lib/format"
import { toast } from "@/lib/toast"
import { useErrorText } from "@/lib/errors"
import { useSession } from "@/lib/session"

function CheckAgain({ channel }: { channel: Channel }) {
  const errorText = useErrorText()
  const run = useRunCheck(channel.id)
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={run.isPending}
      onClick={() => run.mutate(undefined, { onError: (e) => toast(errorText(e)) })}
    >
      <RefreshCwIcon data-icon="inline-start" />
      <Trans>Check again</Trans>
    </Button>
  )
}

function Row({ row }: { row: SenderRow }) {
  const { i18n } = useLingui()
  const { canManage } = useSession()
  const senderText = useSenderText()
  const channel = row.channel!
  const check = useDeliverability(channel.id).data
  const marks = useMarks()
  const m = check && check.state !== "failed" ? marks(check) : undefined
  const broken = row.status === "no_smtp" || row.status === "no_from"
  const when = check?.checked_at ?? check?.created_at
  return (
    <TableRow
      className={
        broken ? "bg-late/5" : m && (m.dmarc.tone !== "good" || m.spf?.tone === "warn") ? "bg-warn/5" : undefined
      }
    >
      <TableCell className="w-full max-w-0 md:w-auto md:max-w-none">
        <span className="flex items-start gap-3">
          <ProductMark inbox={row.product.inbox} size="sm" className="mt-0.5" />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{channel.name}</span>
            <span className="truncate font-mono text-xs text-muted-foreground" dir="ltr">
              {addressOf(channel)}
            </span>
            {broken && <span className="text-xs text-late">{senderText[row.status as "no_smtp" | "no_from"]}</span>}
            {m && (
              <span className="mt-1 flex flex-wrap gap-x-3 text-xs md:hidden">
                <span>
                  SPF <MarkText mark={m.spf} />
                </span>
                <span>
                  DKIM <MarkText mark={m.dkim} />
                </span>
                <span>
                  DMARC <MarkText mark={m.dmarc} />
                </span>
              </span>
            )}
          </span>
        </span>
      </TableCell>
      <TableCell className="hidden md:table-cell">
        <MarkText mark={m?.spf} />
      </TableCell>
      <TableCell className="hidden md:table-cell">
        <MarkText mark={m?.dkim} />
      </TableCell>
      <TableCell className="hidden md:table-cell">
        <MarkText mark={m?.dmarc} />
      </TableCell>
      <TableCell className="hidden lg:table-cell">
        <MarkText mark={m?.yuva} />
      </TableCell>
      <TableCell className="hidden text-end text-muted-foreground tabular-nums sm:table-cell">
        {isChecking(check) ? <Trans>Checking…</Trans> : when && formatShort(when, i18n.locale)}
      </TableCell>
      <TableCell className="text-end">
        {broken ? (
          <LinkButton variant="outline" size="sm" to={channelTabLink(channel, "settings")}>
            <Trans>Fix</Trans>
          </LinkButton>
        ) : (
          canManage && <CheckAgain channel={channel} />
        )}
      </TableCell>
    </TableRow>
  )
}

export function DomainTable({ rows }: { rows: SenderRow[] }) {
  const { t } = useLingui()
  const shown = rows.filter((r) => r.channel)
  if (shown.length === 0) return null
  return (
    <Box
      title={<Trans>Sender domains</Trans>}
      note={
        <Trans>
          A check sends a test mail through the broadcast account to the channel's own address and reads the receiving
          server's verdict.
        </Trans>
      }
    >
      <BoxTable>
        <Table aria-label={t`Sender domains`}>
          <TableHeader>
            <TableRow>
              <TableHead>{t`Channel`}</TableHead>
              <TableHead className="hidden md:table-cell">SPF</TableHead>
              <TableHead className="hidden md:table-cell">DKIM</TableHead>
              <TableHead className="hidden md:table-cell">DMARC</TableHead>
              <TableHead className="hidden lg:table-cell">{t`Yuva DKIM`}</TableHead>
              <TableHead className="hidden text-end sm:table-cell">{t`Checked`}</TableHead>
              <TableHead>
                <span className="sr-only">{t`Actions`}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((r) => (
              <Row key={r.channel!.id} row={r} />
            ))}
          </TableBody>
        </Table>
      </BoxTable>
    </Box>
  )
}
