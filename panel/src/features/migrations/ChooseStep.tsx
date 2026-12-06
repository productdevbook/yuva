import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"

import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useNumber } from "@/features/broadcasts/numbers"
import { Frame } from "@/features/migrations/Frame"
import { FollowsNotice, FolderWord, WaitingLine } from "@/features/migrations/parts"
import { Note } from "@/features/settings/Note"
import { useMigrationFolders, useMigrationStep, useUpdateMigration } from "@/features/migrations/queries"
import { isHelpdesk, NEVER_READ, useMigrationText } from "@/features/migrations/text"
import { ManyField, SwitchField, TextField } from "@/features/settings/inputs"
import type { Migration, MigrationFolder, MigrationOptionsInput } from "@/lib/api"
import { formatBytes } from "@/lib/format"

type Range = "all" | "3" | "12" | "24" | "custom"

function monthsAgo(n: number, today: string) {
  const d = new Date(today)
  return new Date(Date.UTC(d.getFullYear(), d.getMonth() - n, d.getDate())).toISOString()
}

function sameTime(a: string | null | undefined, b: string | null | undefined) {
  return (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null)
}

function FolderLabel({ f, desk }: { f: MigrationFolder; desk: boolean }) {
  const { i18n } = useLingui()
  const num = useNumber()
  const text = useMigrationText()
  const count = num(f.messages)
  const size = f.size_bytes > 0 ? formatBytes(f.size_bytes, i18n.locale) : ""
  return (
    <span className="flex min-w-0 flex-col font-normal">
      <span className="flex flex-wrap gap-x-2">
        <span className="font-medium">{f.name}</span>
        <span className="text-muted-foreground tabular-nums">
          {desk ? (
            <Plural value={f.messages} one="# conversation" other="# conversations" />
          ) : size ? (
            <Trans>
              {count} messages · {size}
            </Trans>
          ) : (
            <Trans>{count} messages</Trans>
          )}
        </span>
      </span>
      <span className="text-muted-foreground">
        {desk ? (
          (f.address ?? <Trans>No support address</Trans>)
        ) : f.use === "labels" && f.kind === "sent" ? (
          <Trans>Read to suggest your team's addresses: its mail comes from All mail.</Trans>
        ) : f.use === "labels" ? (
          <Trans>Label only: its mail comes from All mail, and its conversations get the label.</Trans>
        ) : (
          text.folderKind[f.kind]
        )}
      </span>
    </span>
  )
}

export default function ChooseStep({ m }: { m: Migration }) {
  const { t } = useLingui()
  const num = useNumber()
  const folders = useMigrationFolders(m.id)
  const update = useUpdateMigration(m.id)
  const scanStep = useMigrationStep(m.id, "scan")
  const [picked, setPicked] = useState<string[] | null>(null)
  const [range, setRange] = useState<Range>(m.options.since ? "custom" : "all")
  const [day, setDay] = useState(m.options.since?.slice(0, 10) ?? "")
  const [skipAuto, setSkipAuto] = useState(m.options.skip_automatic)
  const [today] = useState(() => new Date().toISOString())
  const scanning = m.state === "scanning"
  const ready = m.state === "ready"
  const canEdit = m.actions.includes("update")
  const desk = isHelpdesk(m.source)
  const list = (folders.data ?? []).filter((f) => !NEVER_READ.includes(f.kind))
  const selected = picked ?? list.filter((f) => f.selected).map((f) => f.name)
  const since =
    range === "all" ? null : range === "custom" ? (day ? new Date(day).toISOString() : null) : monthsAgo(+range, today)
  const changed = picked !== null || !sameTime(since, m.options.since) || skipAuto !== m.options.skip_automatic
  const est = m.estimate
  const conversations = num(est?.conversations ?? 0)
  const messages = num(est?.messages ?? 0)

  const scan = useMutation({
    mutationFn: async () => {
      let current = m
      if (changed && canEdit) {
        const options: MigrationOptionsInput = { since, skip_automatic: skipAuto }
        if (picked) options.folders = picked
        current = await update.mutateAsync({ options })
      }
      if (current.actions.includes("scan")) await scanStep.mutateAsync()
      setPicked(null)
    },
  })

  return (
    <Frame
      step="choose"
      m={m}
      title={<Trans>What should Yuva bring?</Trans>}
      text={
        desk ? (
          <Trans>
            Pick what to bring and how far back to go. The scan lists the tickets to show exactly what will be imported;
            nothing is imported yet.
          </Trans>
        ) : (
          <Trans>
            Pick the folders and how far back to go. The scan reads only the headers to show exactly what will be
            imported; nothing is imported yet.
          </Trans>
        )
      }
    >
      <FollowsNotice m={m} />
      <SettingsPart
        title={<FolderWord m={m} />}
        text={
          desk ? (
            <Trans>Spam and deleted tickets are never imported.</Trans>
          ) : (
            <Trans>Spam, trash and drafts are never read.</Trans>
          )
        }
      >
        {folders.isPending ? (
          <RowSkeletons count={3} />
        ) : (
          <ManyField
            id="migration-folder"
            list
            label={<span className="sr-only">{<FolderWord m={m} />}</span>}
            value={selected}
            disabled={!canEdit}
            options={list.map((f) => [f.name, <FolderLabel key={f.id} f={f} desk={desk} />] as const)}
            onChange={setPicked}
          />
        )}
        {canEdit && (picked || m.options.folders) && (
          <Button
            variant="outline"
            className="self-start"
            disabled={update.isPending}
            onClick={() => update.mutate({ options: { folders: null } }, { onSuccess: () => setPicked(null) })}
          >
            <Trans>Use the usual choice</Trans>
          </Button>
        )}
        <ErrorAlert error={folders.error} />
      </SettingsPart>
      <SettingsPart
        title={<Trans>How far back</Trans>}
        text={
          desk ? (
            <Trans>A conversation is taken whole when it was last updated in the range.</Trans>
          ) : (
            <Trans>A thread is taken whole when its last message is in the range.</Trans>
          )
        }
      >
        <fieldset disabled={!canEdit} className="flex flex-col gap-4">
          <Choices
            label={t`How far back`}
            value={range}
            options={[
              ["all", t`Everything`],
              ["3", t`3 months`],
              ["12", t`12 months`],
              ["24", t`24 months`],
              ["custom", t`Since…`],
            ]}
            onChange={setRange}
          />
          {range === "custom" && (
            <TextField
              id="migration-since"
              label={<Trans>Threads whose last message is on or after</Trans>}
              type="date"
              max={today.slice(0, 10)}
              className="w-48"
              value={day}
              onChange={setDay}
            />
          )}
          {!desk && (
            <SwitchField
              id="migration-skip-automatic"
              label={<Trans>Skip threads that contain only automatic mail</Trans>}
              hint={<Trans>Auto-replies, newsletters and delivery reports nobody answered.</Trans>}
              checked={skipAuto}
              disabled={!canEdit}
              onChange={setSkipAuto}
            />
          )}
        </fieldset>
      </SettingsPart>
      {scanning && (
        <Note
          title={
            <span className="flex items-center gap-2">
              <Spinner />
              {desk ? <Trans>Listing the tickets…</Trans> : <Trans>Scanning the headers…</Trans>}
            </span>
          }
        >
          <WaitingLine m={m} />
          {desk ? (
            <Trans>
              Only read requests are sent. You can close this page; the scan goes on and the list in Settings shows when
              it is done.
            </Trans>
          ) : (
            <Trans>
              Only headers are read: no message is opened or marked. You can close this page; the scan goes on and the
              list in Settings shows when it is done.
            </Trans>
          )}
        </Note>
      )}
      {ready && est && !changed && (
        <Note
          title={
            <Trans>
              Scan finished: {conversations} conversations, {messages} messages
            </Trans>
          }
        >
          <Trans>Next, choose where they go.</Trans>
        </Note>
      )}
      <ErrorAlert error={scan.error ?? update.error} />
      <div className="flex flex-wrap gap-2">
        {(!ready || changed) && (
          <Button
            disabled={scanning || scan.isPending || (!canEdit && !m.actions.includes("scan")) || selected.length === 0}
            onClick={() => scan.mutate()}
          >
            {ready || est ? <Trans>Scan again</Trans> : <Trans>Scan</Trans>}
          </Button>
        )}
        {(ready || scanning) && !changed && (
          <LinkButton variant={ready ? "default" : "outline"} to={`/migrations/${m.id}/map`}>
            <Trans>Continue</Trans>
          </LinkButton>
        )}
      </div>
    </Frame>
  )
}
