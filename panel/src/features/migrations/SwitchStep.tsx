import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Choices } from "@/components/Choices"
import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { useNumber } from "@/features/broadcasts/numbers"
import { Frame } from "@/features/migrations/Frame"
import { StateAnnouncement, StateBadge, Steps } from "@/features/migrations/parts"
import { Note, OutLink } from "@/features/settings/Note"
import { Probe } from "@/features/migrations/Probe"
import { guideUrl, isHelpdesk } from "@/features/migrations/text"
import { useMigrationConfirms } from "@/features/migrations/useMigrationConfirms"
import { isGoogle, useWaySteps, type Way } from "@/features/migrations/ways"
import { useNow } from "@/hooks/use-now"
import type { Migration, MigrationPreset } from "@/lib/api"
import { formatDate, formatDateTime, formatRelative } from "@/lib/format"

function Confirmation({ m }: { m: Migration }) {
  const { i18n } = useLingui()
  const c = m.forwarding_confirmation
  if (!c)
    return isGoogle(m) && !m.verified_at ? (
      <Note>
        <Trans>Waiting for Google's confirmation code…</Trans>
      </Note>
    ) : null
  const when = formatDateTime(c.received_at, i18n.locale)
  return (
    <div className="flex flex-col gap-3 text-sm" role="status" aria-live="polite">
      <p className="font-medium">
        <Trans>Google sent a confirmation code</Trans>
      </p>
      <CopyText value={c.code} />
      <p className="text-muted-foreground">
        {c.from ? (
          <Trans>
            For {c.from}, received {when}. Enter it in Gmail's forwarding settings, or open the link.
          </Trans>
        ) : (
          <Trans>Received {when}. Enter it in Gmail's forwarding settings, or open the link.</Trans>
        )}
      </p>
      {c.link && (
        <OutLink href={c.link}>
          <Trans>Open Google's confirmation page</Trans>
        </OutLink>
      )}
    </div>
  )
}

function Quiet({ m, provider }: { m: Migration; provider: string }) {
  const { i18n } = useLingui()
  const num = useNumber()
  const now = useNow(30_000)
  const hours = num(m.options.quiet_period_hours)
  const desk = isHelpdesk(m.source)
  if (!m.verified_at || !m.quiet_until)
    return desk ? (
      <Trans>
        Once a test message arrives, Yuva waits {hours} hours. If nothing reaches only {provider} in that time, the
        migration finishes on its own. You can also finish it yourself.
      </Trans>
    ) : (
      <Trans>
        Once a test message arrives, Yuva waits {hours} hours. If nothing reaches only the old mailbox in that time, the
        migration finishes on its own. You can also finish it yourself.
      </Trans>
    )
  const when = formatRelative(m.quiet_until, i18n.locale, now)
  const at = formatDateTime(m.quiet_until, i18n.locale)
  if (new Date(m.quiet_until).getTime() <= now)
    return <Trans>The quiet period is over; the migration finishes at the next sync.</Trans>
  return desk ? (
    <Trans>
      If nothing reaches only {provider}, the migration finishes on its own {when} ({at}).
    </Trans>
  ) : (
    <Trans>
      If nothing reaches only the old mailbox, the migration finishes on its own {when} ({at}).
    </Trans>
  )
}

function SyncedAt({ at }: { at: string }) {
  const { i18n } = useLingui()
  const when = formatRelative(at, i18n.locale, useNow(30_000))
  return <Trans>Last read {when}</Trans>
}

export default function SwitchStep({ m, preset }: { m: Migration; preset: MigrationPreset }) {
  const { t, i18n } = useLingui()
  const provider = preset.name
  const address = m.source_address
  const [way, setWay] = useState<Way>("forward")
  const steps = useWaySteps(m, provider)
  const ask = useMigrationConfirms(m)
  const syncUntil = m.sync_until ? formatDate(m.sync_until, i18n.locale) : ""
  const shown = m.forwarding_address ? way : "mx"
  return (
    <Frame
      step="switch"
      m={m}
      title={<Trans>Switch your mail to Yuva</Trans>}
      text={
        isHelpdesk(m.source) ? (
          <Trans>
            History is in. Yuva keeps reading {provider} every two minutes, so nothing is lost while you send the mail
            of {address} to Yuva.
          </Trans>
        ) : (
          <Trans>
            History is in. Yuva keeps reading {address} every two minutes, so nothing is lost while you send its mail to
            Yuva.
          </Trans>
        )
      }
    >
      <StateAnnouncement items={[m]} />
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <StateBadge m={m} />
        {m.synced_at && <SyncedAt at={m.synced_at} />}
      </div>
      <SettingsPart
        title={<Trans>1. Send the mail to Yuva</Trans>}
        text={
          !m.forwarding_address && (
            <Trans>This server has no forwarding address, so the mail reaches Yuva through an MX change.</Trans>
          )
        }
      >
        {m.forwarding_address && (
          <Choices<Way>
            label={t`How to send the mail`}
            value={way}
            options={[
              ["forward", t`Forwarding`],
              ["route", t`Admin routing`],
              ["mx", t`MX change`],
            ]}
            onChange={setWay}
          />
        )}
        <Steps steps={steps[shown]} />
        <p className="text-sm text-muted-foreground">{steps.note[shown]}</p>
        {m.forwarding_address && shown !== "mx" && (
          <div className="flex flex-col gap-2 text-sm">
            <span className="font-medium">
              <Trans>Forwarding address</Trans>
            </span>
            <CopyText value={m.forwarding_address} />
          </div>
        )}
        {shown === "forward" && <Confirmation m={m} />}
        <OutLink variant="ghost" href={guideUrl(shown === "mx" ? "email" : preset.guide)}>
          <Trans>Read the guide</Trans>
        </OutLink>
      </SettingsPart>
      <SettingsPart
        title={<Trans>2. Check that it arrives</Trans>}
        text={
          <Trans>
            Yuva mails {address} a short test message. When it reaches Yuva by the new route, the switch works.
          </Trans>
        }
      >
        <Probe m={m} provider={provider} />
      </SettingsPart>
      <SettingsPart title={<Trans>3. Finish</Trans>} text={<Quiet m={m} provider={provider} />}>
        {syncUntil && (
          <p className="text-sm text-muted-foreground">
            <Trans>If it is not finished by {syncUntil}, sync stops on its own and the credentials are deleted.</Trans>
          </p>
        )}
        <ErrorAlert error={ask.error} />
        <div className="flex flex-wrap gap-2">
          {m.actions.includes("finish") && (
            <Button variant={m.verified_at ? "default" : "outline"} disabled={ask.pending} onClick={ask.finish}>
              {m.verified_at ? <Trans>Finish now</Trans> : <Trans>Finish without checking</Trans>}
            </Button>
          )}
          {m.actions.includes("cancel") && (
            <Button variant="destructive" disabled={ask.pending} onClick={ask.cancel}>
              <Trans>Cancel migration</Trans>
            </Button>
          )}
        </div>
        {ask.dialog}
      </SettingsPart>
    </Frame>
  )
}
