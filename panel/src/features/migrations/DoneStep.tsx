import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { SettingsPart } from "@/components/SettingsPart"
import { Stats } from "@/components/Stats"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { useNumber } from "@/features/broadcasts/numbers"
import { Access } from "@/features/migrations/Access"
import { Frame } from "@/features/migrations/Frame"
import { SkippedList, StateAnnouncement } from "@/features/migrations/parts"
import { useCreateMigration, useMigrations } from "@/features/migrations/queries"
import { isHelpdesk } from "@/features/migrations/text"
import { useMigrationConfirms } from "@/features/migrations/useMigrationConfirms"
import type { Migration, MigrationPreset } from "@/lib/api"

function NewerMail({ m }: { m: Migration }) {
  const { navigate } = useRouter()
  const create = useCreateMigration()
  const list = useMigrations()
  const next = list.data?.pages.flatMap((p) => p.items).find((x) => x.follows_migration_id === m.id)
  const address = m.source_address
  const gmail = ["gmail.com", "googlemail.com"].includes(address.split("@")[1]?.toLowerCase() ?? "")
  const start = () =>
    create.mutate(
      {
        preset: gmail ? "gmail" : "google_workspace",
        source_address: address,
        ...(m.inbox_id ? { inbox_id: m.inbox_id } : {}),
        ...(m.channel_id ? { channel_id: m.channel_id } : {}),
      },
      { onSuccess: (n) => void navigate(`/migrations/${n.id}/connect`) }
    )
  return (
    <SettingsPart
      title={<Trans>Newer mail and the switch</Trans>}
      text={
        <Trans>
          The file holds the mail up to the day you exported it. Connect {address} with an app password: Yuva reads only
          the mail since then, then helps you switch the mailbox's mail over to Yuva.
        </Trans>
      }
    >
      <ErrorAlert error={create.error} />
      {next ? (
        <LinkButton className="self-start" to={`/migrations/${next.id}`}>
          <Trans>Continue with the newer mail</Trans>
        </LinkButton>
      ) : (
        <Button className="self-start" disabled={create.isPending || list.isPending} onClick={start}>
          <Trans>Connect {address}</Trans>
        </Button>
      )}
    </SettingsPart>
  )
}

export default function DoneStep({ m, preset }: { m: Migration; preset: MigrationPreset }) {
  const { t } = useLingui()
  const num = useNumber()
  const ask = useMigrationConfirms(m)
  const address = m.source_address
  const provider = preset.name
  const est = m.estimate
  const removing = m.state === "removing"
  const removed = m.state === "removed"
  const completed = m.state === "completed"
  const desk = isHelpdesk(m.source)
  const source = desk ? provider : address
  const removable = m.removable_conversations ?? 0
  return (
    <Frame
      step="done"
      m={m}
      title={
        completed && desk ? (
          <Trans>The history from {provider} is in Yuva</Trans>
        ) : completed ? (
          <Trans>{address} is in Yuva</Trans>
        ) : removing ? (
          <Trans>Removing imported history…</Trans>
        ) : removed ? (
          <Trans>Imported history removed</Trans>
        ) : (
          <Trans>Migration cancelled</Trans>
        )
      }
      text={
        completed && m.source === "file" ? (
          <Trans>The history from the export file is copied into Yuva.</Trans>
        ) : completed ? (
          <Trans>The history is copied and its mail now reaches Yuva.</Trans>
        ) : removed ? (
          <Trans>Conversations nobody wrote in after the import are deleted. Nothing changed in {source}.</Trans>
        ) : removing ? (
          <Trans>Conversations your team wrote in stay. Nothing changes in {source}.</Trans>
        ) : (
          <Trans>What was imported stays. Nothing changed in {source}.</Trans>
        )
      }
    >
      <StateAnnouncement items={[m]} />
      {removing && <Progress value={null} aria-label={t`Removing imported history`} />}
      {!removed && (
        <SettingsPart title={<Trans>What happened</Trans>}>
          <Stats
            stats={[
              { key: "conv", label: <Trans>Conversations</Trans>, value: num(m.imported_conversations ?? 0) },
              ...(desk ? [] : [{ key: "msg", label: <Trans>Messages imported</Trans>, value: num(m.counts.imported) }]),
              { key: "dup", label: <Trans>Already in Yuva</Trans>, value: num(m.counts.duplicate) },
              {
                key: "skip",
                label: <Trans>Skipped or failed</Trans>,
                value: num(m.counts.skipped + m.counts.failed),
              },
              ...(est
                ? [
                    { key: "contacts", label: <Trans>New contacts</Trans>, value: num(est.contacts_new) },
                    { key: "labels", label: <Trans>Labels</Trans>, value: num(est.labels.length) },
                  ]
                : []),
            ]}
          />
          {est && (
            <>
              <h3 className="text-sm font-medium">
                <Trans>Not imported</Trans>
              </h3>
              <SkippedList skipped={est.skipped} />
            </>
          )}
        </SettingsPart>
      )}
      {completed && m.preset === "takeout" && <NewerMail m={m} />}
      <Access m={m} preset={preset} />
      <ErrorAlert error={ask.error} />
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {m.inbox_id && (
            <LinkButton to={`/inbox?product=${m.inbox_id}`}>
              <Trans>Open the inbox</Trans>
            </LinkButton>
          )}
          {m.actions.includes("remove_history") && (
            <Button variant="destructive" disabled={ask.pending} onClick={ask.removeHistory}>
              <Trans>Remove imported history</Trans>
            </Button>
          )}
        </div>
        {m.actions.includes("remove_history") && (
          <p className="text-sm text-muted-foreground">
            <Plural
              value={removable}
              one="# imported conversation nobody wrote in since can be removed."
              other="# imported conversations nobody wrote in since can be removed."
            />
          </p>
        )}
      </div>
      {ask.dialog}
    </Frame>
  )
}
