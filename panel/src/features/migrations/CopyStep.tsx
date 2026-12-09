import { Plural, Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { useNumber } from "@/features/broadcasts/numbers"
import { Frame } from "@/features/migrations/Frame"
import { FolderWord, MigrationBar, StateAnnouncement, StateBadge } from "@/features/migrations/parts"
import { Note } from "@/features/settings/Note"
import { PeriodsReady } from "@/features/migrations/PeriodsReady"
import { Problems } from "@/features/migrations/Problems"
import { percentOf, useMigrationFolders, useMigrationStep } from "@/features/migrations/queries"
import { isWaiting, needsReconnect } from "@/features/migrations/steps"
import { isHelpdesk } from "@/features/migrations/text"
import { useMigrationConfirms } from "@/features/migrations/useMigrationConfirms"
import type { Migration, MigrationFolder, MigrationPreset } from "@/lib/api"
import { formatDateTime, formatDuration } from "@/lib/format"

function FolderRow({ f }: { f: MigrationFolder }) {
  const { t } = useLingui()
  const num = useNumber()
  const count = f.imported + f.duplicate + f.skipped + f.failed
  const percent = f.messages > 0 ? Math.min(100, Math.floor((count / f.messages) * 100)) : 0
  const done = num(count)
  const total = num(f.messages)
  const name = f.name
  return (
    <li className="flex flex-col gap-2 border-b py-3 last:border-b-0">
      <span className="flex justify-between gap-3">
        <span className="min-w-0 truncate">{name}</span>
        <span className="shrink-0 text-muted-foreground tabular-nums">
          <Trans>
            {done} of {total}
          </Trans>
        </span>
      </span>
      <Progress value={percent} aria-label={t`${name} copied`} />
      {f.failed > 0 && (
        <span className="text-late">
          <Plural value={f.failed} one="# failed" other="# failed" />
        </span>
      )}
    </li>
  )
}

function Attention({ m, provider, desk }: { m: Migration; provider: string; desk: boolean }) {
  return (
    <Note danger title={m.state_reason || <Trans>Needs attention</Trans>}>
      {m.source === "file" ? (
        <Trans>Nothing is lost: when it continues, copying picks up where it stopped.</Trans>
      ) : desk ? (
        <Trans>Nothing is lost: once {provider} is signed in again, copying continues where it stopped.</Trans>
      ) : m.preset === "microsoft" ? (
        <Trans>Nothing is lost: once you sign in with Microsoft again, copying continues where it stopped.</Trans>
      ) : (
        <Trans>Nothing is lost: once the mailbox is connected again, copying continues where it stopped.</Trans>
      )}
      {needsReconnect(m) && (
        <LinkButton className="text-primary-foreground! no-underline!" to={`/migrations/${m.id}/connect`}>
          {m.preset === "microsoft" ? <Trans>Sign in again</Trans> : <Trans>Reconnect</Trans>}
        </LinkButton>
      )}
    </Note>
  )
}

export default function CopyStep({ m, preset }: { m: Migration; preset: MigrationPreset }) {
  const { i18n } = useLingui()
  const num = useNumber()
  const folders = useMigrationFolders(m.id)
  const pause = useMigrationStep(m.id, "pause")
  const resume = useMigrationStep(m.id, "resume")
  const ask = useMigrationConfirms(m)
  const can = (a: Migration["actions"][number]) => m.actions.includes(a)
  const address = m.source_address
  const provider = preset.name
  const desk = isHelpdesk(m.source)
  const from = desk ? provider : address
  const rate = num(m.rate_per_minute ?? 0)
  const left = m.seconds_left ? formatDuration(m.seconds_left, i18n.locale) : ""
  const waiting = isWaiting(m) && m.waiting_until ? formatDateTime(m.waiting_until, i18n.locale) : ""
  const imported = num(m.counts.imported)
  const already = num(m.counts.duplicate)
  const skipped = num(m.counts.skipped)
  const failed = num(m.counts.failed)
  const rows = (folders.data ?? []).filter((f) => f.selected && f.use === "import")
  return (
    <Frame
      step="copy"
      m={m}
      title={desk ? <Trans>Copying {provider}</Trans> : <Trans>Copying {address}</Trans>}
      text={<Trans>Newest conversations first. You can close this page; members can work meanwhile.</Trans>}
    >
      <StateAnnouncement items={[m]} />
      <section className="flex flex-col gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {m.counts.total > 0 && (
            <span aria-hidden className="text-4xl font-light tabular-nums">
              {percentOf(m)}%
            </span>
          )}
          <StateBadge m={m} />
          {m.state === "copying" && !waiting && (m.rate_per_minute ?? 0) > 0 && (
            <span className="ms-auto text-muted-foreground tabular-nums">
              {left ? (
                <Trans>
                  {rate} a minute · about {left} left
                </Trans>
              ) : (
                <Trans>{rate} a minute</Trans>
              )}
            </span>
          )}
        </div>
        <MigrationBar m={m} />
        <p className="text-muted-foreground tabular-nums">
          <Trans>
            <b className="font-medium text-foreground">{imported}</b> imported · {already} already in Yuva ·{" "}
            <span className={m.counts.skipped > 0 ? "text-warn" : undefined}>{skipped} skipped</span> ·{" "}
            <span className={m.counts.failed > 0 ? "text-late" : undefined}>{failed} failed</span>
          </Trans>
        </p>
      </section>
      {waiting && (
        <Note
          title={
            <Trans>
              Waiting for {provider}'s limit; continues at {waiting}.
            </Trans>
          }
        >
          {m.state_reason}
        </Note>
      )}
      {m.state === "needs_attention" && <Attention m={m} provider={provider} desk={desk} />}
      {m.state === "paused" && (
        <Note>
          <Trans>Paused. Nothing is read from {from} until you resume.</Trans>
        </Note>
      )}
      <ErrorAlert error={pause.error ?? resume.error ?? ask.error} />
      <div className="flex flex-wrap items-center justify-end gap-2 rounded-lg bg-band px-3 py-2.5 empty:hidden">
        {can("pause") && (
          <span className="me-auto text-sm text-muted-foreground">
            <Trans>Pause finishes the batch being copied (at most 50 messages), then stops.</Trans>
          </span>
        )}
        {can("pause") && (
          <Button variant="outline" disabled={pause.isPending} onClick={() => pause.mutate()}>
            <Trans>Pause</Trans>
          </Button>
        )}
        {can("resume") && !needsReconnect(m) && (
          <Button disabled={resume.isPending} onClick={() => resume.mutate()}>
            <Trans>Resume</Trans>
          </Button>
        )}
        {can("cancel") && (
          <Button variant="destructive" disabled={ask.pending} onClick={ask.cancel}>
            <Trans>Cancel migration</Trans>
          </Button>
        )}
      </div>
      {ask.dialog}
      {rows.length > 0 && (
        <SettingsPart title={<FolderWord m={m} />}>
          <ul className="text-sm">
            {rows.map((f) => (
              <FolderRow key={f.id} f={f} />
            ))}
          </ul>
        </SettingsPart>
      )}
      <PeriodsReady m={m} />
      <Problems m={m} />
    </Frame>
  )
}
