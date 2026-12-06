import { Trans, useLingui } from "@lingui/react/macro"
import { CircleAlertIcon, CircleCheckIcon, CircleDashedIcon, TriangleAlertIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { isChecking, useDeliverability } from "@/features/broadcasts/deliverability"
import { Loaded } from "@/features/settings/Loaded"
import { Note } from "@/features/settings/Note"
import { RateLimited, useRunCheck } from "@/features/settings/products/deliverability"
import { useDeliverabilityLines, type Tone } from "@/features/settings/products/deliverabilityLines"
import type { Channel, DeliverabilityCheck } from "@/lib/api"
import { formatDateTime, formatShort } from "@/lib/format"

const ICONS: Record<Tone, React.ReactNode> = {
  ok: <CircleCheckIcon className="mt-0.5 size-4 shrink-0 text-good" />,
  warn: <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warn" />,
  bad: <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-late" />,
  unknown: <CircleDashedIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />,
}

function Lines({ check }: { check: DeliverabilityCheck }) {
  const lines = useDeliverabilityLines(check)
  return (
    <ul className="text-sm">
      {lines.map((l) => (
        <li key={l.key} className="flex gap-2.5 border-b py-2.5 last:border-b-0">
          {ICONS[l.tone]}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="font-medium">{l.title}</span>
            <span className="text-muted-foreground">{l.text}</span>
            {l.record && (
              <code className="text-xs break-all text-muted-foreground" dir="ltr">
                {l.record}
              </code>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

function StateNote({ check, address }: { check: DeliverabilityCheck; address: string }) {
  switch (check.state) {
    case "queued":
    case "sent":
      return (
        <Note>
          <Trans>
            A test mail is on its way to {address}. The result shows here when it arrives, usually within a minute and
            at most 10 minutes.
          </Trans>
        </Note>
      )
    case "failed":
      return (
        <Note danger title={check.error}>
          <Trans>
            The test mail could not be sent through the channel’s broadcast account. Check its SMTP settings.
          </Trans>
        </Note>
      )
    case "timeout":
      return (
        <Note>
          <span>
            <Trans>
              The test mail did not come back within 10 minutes, so only DNS was checked. Make sure mail to {address}{" "}
              reaches Yuva (its forwarding or MX), then check again.
            </Trans>
          </span>
        </Note>
      )
    case "unverifiable":
      return (
        <Note>
          <Trans>
            The test mail arrived without results from a receiving server this Yuva trusts, so SPF, DKIM and DMARC could
            not be read and only DNS was checked. Ask the server’s operator to set the trusted receiving server.
          </Trans>
        </Note>
      )
    case "received":
      return null
  }
}

export function Deliverability({ channel }: { channel: Channel }) {
  const { i18n } = useLingui()
  const check = useDeliverability(channel.id)
  const run = useRunCheck(channel.id)
  const address = channel.email?.address ?? ""
  const sends = !!channel.email?.smtp || !!channel.email?.broadcast_smtp
  const busy = run.isPending || isChecking(check.data)
  const limited = run.error instanceof RateLimited ? run.error : null
  const retry = limited ? formatShort(new Date(limited.retryAt).toISOString(), i18n.locale) : ""
  return (
    <SettingsPart
      title={
        <span id="deliverability">
          <Trans>Deliverability</Trans>
        </span>
      }
      text={
        <Trans>
          A check sends a test mail through the broadcast account to the channel’s own address and reads how the
          receiving server judged it, then looks up the domain’s DNS. Up to six checks an hour.
        </Trans>
      }
    >
      <Loaded query={check}>
        {(c) => {
          if (!c)
            return (
              <p className="text-sm text-muted-foreground">
                {sends ? (
                  <Trans>Never checked. Run a check before the first broadcast; the review warns until you do.</Trans>
                ) : (
                  <Trans>This channel has no SMTP account, so it cannot send broadcasts or a test mail.</Trans>
                )}
              </p>
            )
          const when = formatDateTime(c.checked_at ?? c.created_at, i18n.locale)
          return (
            <>
              <p className="text-sm">
                <span className="font-medium" dir="ltr">
                  {c.domain}
                </span>{" "}
                <span className="text-muted-foreground">
                  {c.checked_at ? <Trans>Checked {when}</Trans> : <Trans>Started {when}</Trans>}
                </span>
              </p>
              <StateNote check={c} address={address} />
              {c.state !== "failed" && <Lines check={c} />}
            </>
          )
        }}
      </Loaded>
      {sends && (
        <Button variant="outline" className="self-start" disabled={busy} onClick={() => run.mutate()}>
          {busy && <Spinner data-icon="inline-start" />}
          {check.data ? <Trans>Check again</Trans> : <Trans>Run a check</Trans>}
        </Button>
      )}
      {limited ? (
        <Note danger>
          <Trans>That was the sixth check this hour. You can check again at {retry}.</Trans>
        </Note>
      ) : (
        <ErrorAlert error={run.error} />
      )}
    </SettingsPart>
  )
}
