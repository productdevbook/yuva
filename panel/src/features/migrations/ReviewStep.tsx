import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SettingsPart } from "@/components/SettingsPart"
import { Stats } from "@/components/Stats"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useNumber } from "@/features/broadcasts/numbers"
import { Frame } from "@/features/migrations/Frame"
import { SkippedList, WaitingLine } from "@/features/migrations/parts"
import { Note } from "@/features/settings/Note"
import { PreviewThread } from "@/features/migrations/PreviewThread"
import { useMigrationPreview, useMigrationStep } from "@/features/migrations/queries"
import { isHelpdesk } from "@/features/migrations/text"
import type { Migration, MigrationEstimate, MigrationPreset } from "@/lib/api"
import { formatBytes, formatDate, formatDuration } from "@/lib/format"

function DryRun({ est, desk }: { est: MigrationEstimate; desk: boolean }) {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const incoming = num(est.messages_in)
  const outgoing = num(est.messages_out)
  const existing = num(est.contacts_existing)
  const created = est.labels.filter((l) => l.action === "create").length
  const attachments = num(est.attachments)
  const attachmentSize = formatBytes(est.attachment_bytes, i18n.locale)
  const attachmentsLeft = num(est.attachments_skipped)
  const range = [est.oldest_at, est.newest_at].flatMap((d) => (d ? [formatDate(d, i18n.locale)] : []))
  const time = [...new Set([est.seconds_min, est.seconds_max].map((s) => formatDuration(s, i18n.locale)))].join(" – ")
  return (
    <>
      <SettingsPart title={<Trans>What comes over</Trans>}>
        <Stats
          stats={[
            {
              key: "conversations",
              label: <Trans>Conversations</Trans>,
              value: num(est.conversations),
              note: desk && <Trans>Each with all its messages and notes</Trans>,
            },
            {
              key: "messages",
              label: <Trans>Messages</Trans>,
              value: num(est.messages),
              note: (
                <Trans>
                  {incoming} received, {outgoing} sent
                </Trans>
              ),
            },
            {
              key: "contacts",
              label: <Trans>New contacts</Trans>,
              value: num(est.contacts_new),
              note: <Trans>{existing} already in Yuva</Trans>,
            },
            {
              key: "labels",
              label: <Trans>Labels</Trans>,
              value: num(est.labels.length),
              note: <Plural value={created} one="# new" other="# new" />,
            },
          ]}
        />
        <Facts
          rows={[
            ...(range.length === 2 ? [[t`Dates`, range.join(" – ")] as [string, string]] : []),
            [
              t`Attachments`,
              <Trans key="a">
                {attachments} files, {attachmentSize}
              </Trans>,
            ],
            [t`Storage`, formatBytes(est.storage_bytes, i18n.locale)],
            [t`Time`, time],
          ]}
        />
        {est.attachments_skipped > 0 && (
          <p className="text-sm text-muted-foreground">
            <Trans>
              {attachmentsLeft} attachments are over this server's size limit or of a type it does not keep; they stay
              in the original message.
            </Trans>
          </p>
        )}
      </SettingsPart>
      {est.labels.length > 0 && (
        <SettingsPart title={<Trans>Labels</Trans>}>
          <Facts
            end
            rows={est.labels.map((l) => [
              l.action === "create" ? `${l.name} (${t`new`})` : l.name,
              <Plural key={l.name} value={l.conversations} one="# conversation" other="# conversations" />,
            ])}
          />
        </SettingsPart>
      )}
      <SettingsPart title={<Trans>Not imported</Trans>}>
        <SkippedList skipped={est.skipped} />
      </SettingsPart>
    </>
  )
}

function Preview({ m }: { m: Migration }) {
  const preview = useMigrationPreview(m)
  return (
    <SettingsPart title={<Trans>How the newest conversations will look</Trans>}>
      {preview.isPending ? (
        <RowSkeletons count={3} />
      ) : (
        preview.data?.map((thread, i) => <PreviewThread key={i} thread={thread} />)
      )}
      <ErrorAlert error={preview.error} />
    </SettingsPart>
  )
}

export default function ReviewStep({ m, preset }: { m: Migration; preset: MigrationPreset }) {
  const { navigate } = useRouter()
  const start = useMigrationStep(m.id, "start")
  const est = m.estimate
  const scanning = m.state === "scanning"
  const address = m.source_address
  const desk = isHelpdesk(m.source)
  const provider = preset.name
  return (
    <Frame
      step="review"
      m={m}
      title={<Trans>Check before anything is copied</Trans>}
      text={
        desk ? (
          <Trans>This is the dry run for {provider}. Nothing is imported until you start.</Trans>
        ) : (
          <Trans>This is the dry run for {address}. Nothing is imported until you start.</Trans>
        )
      }
    >
      {scanning && (
        <Note
          title={
            <span className="flex items-center gap-2">
              <Spinner />
              <Trans>Planning the import with your choices…</Trans>
            </span>
          }
        >
          <WaitingLine m={m} />
        </Note>
      )}
      {est ? (
        <>
          <DryRun est={est} desk={desk} />
          <Preview m={m} />
        </>
      ) : (
        !scanning && <RowSkeletons count={3} />
      )}
      <ErrorAlert error={start.error} />
      <div className="flex flex-col gap-3">
        <Button
          className="self-start"
          disabled={scanning || !est || !m.actions.includes("start") || start.isPending}
          onClick={() => start.mutate(undefined, { onSuccess: () => void navigate(`/migrations/${m.id}/copy`) })}
        >
          {start.isPending && <Spinner data-icon="inline-start" />}
          <Trans>Start migration</Trans>
        </Button>
        <p className="text-sm text-muted-foreground">
          <Trans>
            History arrives quietly, newest first: no notifications, no auto-replies, nothing unread. Your team can work
            meanwhile.
          </Trans>
        </p>
      </div>
    </Frame>
  )
}
