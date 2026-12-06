import { Trans, useLingui } from "@lingui/react/macro"
import { FileUpIcon } from "lucide-react"
import { useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { useNumber } from "@/features/broadcasts/numbers"
import { Guide, Ready } from "@/features/migrations/ConnectParts"
import { Frame } from "@/features/migrations/Frame"
import { useGuides } from "@/features/migrations/guides"
import { Note } from "@/features/settings/Note"
import { useMigrationUpload } from "@/features/migrations/queries"
import { useFormatText } from "@/features/migrations/text"
import { remembered, useExportUpload, type LocalProblem } from "@/features/migrations/upload"
import { UploadProgress } from "@/features/migrations/UploadProgress"
import { SwitchField } from "@/features/settings/inputs"
import { ApiError, type Migration, type MigrationPreset } from "@/lib/api"
import { formatBytes } from "@/lib/format"
import { cn } from "@/lib/utils"

function CutOff({ m, parts, bytes }: { m: Migration; parts: number; bytes: number }) {
  const { i18n } = useLingui()
  const num = useNumber()
  const before = remembered(m.id)
  const count = num(parts)
  const size = formatBytes(bytes, i18n.locale)
  const name = before?.name ?? ""
  const total = formatBytes(before?.size ?? 0, i18n.locale)
  return (
    <Note
      title={
        <Trans>
          An upload was cut off: {count} parts, {size}, are already on the server.
        </Trans>
      }
    >
      {before ? (
        <Trans>
          It was {name} ({total}). Pick it again to send only what is missing.
        </Trans>
      ) : (
        <Trans>Pick the same file again to send only what is missing.</Trans>
      )}
    </Note>
  )
}

function Problem({ problem, onFresh }: { problem: LocalProblem; onFresh?: () => void }) {
  const { i18n } = useLingui()
  const num = useNumber()
  if (problem.kind === "other_file") {
    const count = num(problem.stored)
    return (
      <Note danger>
        <Trans>
          This is not the file whose {count} parts are on the server. Pick that file again to continue, or send this one
          from the start.
        </Trans>
        {onFresh && (
          <Button variant="outline" onClick={onFresh}>
            <Trans>Send this file from the start</Trans>
          </Button>
        )}
      </Note>
    )
  }
  const size = problem.kind === "too_large" ? formatBytes(problem.size, i18n.locale) : ""
  const max = problem.kind === "too_large" ? formatBytes(problem.max, i18n.locale) : ""
  return (
    <Note danger>
      {problem.kind === "too_large" ? (
        <Trans>
          The file is {size}; this server takes export files of up to {max}. Split the export, or ask the server's
          operator.
        </Trans>
      ) : problem.kind === "empty" ? (
        <Trans>The file is empty.</Trans>
      ) : problem.kind === "archive" ? (
        <Trans>This is a compressed archive. Unzip the Takeout archive and upload the .mbox file.</Trans>
      ) : (
        <Trans>This migration has ended, so nothing more can be uploaded. Start a new one for another file.</Trans>
      )}
    </Note>
  )
}

export default function UploadStep({ m, preset }: { m: Migration; preset: MigrationPreset }) {
  const { t, i18n } = useLingui()
  const guide = useGuides()[m.preset]
  const formatText = useFormatText()
  const takeout = m.preset === "takeout"
  const canUpload = m.state === "draft" && m.actions.includes("upload")
  const server = useMigrationUpload(m.id, canUpload)
  const upload = useExportUpload(m)
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [mboxo, setMboxo] = useState(false)
  const { state, busy } = upload
  const address = m.source_address
  const file = m.upload?.completed_at ? m.upload : undefined
  const refused = state.error instanceof ApiError && state.error.code === "file_refused"
  const stored = server.data && !server.data.completed_at ? server.data : undefined
  const cutOff = !busy && state.phase !== "done" && !!stored && stored.parts.length > 0 && !state.problem

  const pick = (f: File | undefined) => {
    if (f && !busy) void upload.start(f, { mbox: mboxo ? "mboxo" : "mboxrd" })
  }

  return (
    <Frame
      step="connect"
      m={m}
      title={<Trans>Upload the export of {address}</Trans>}
      text={
        takeout ? (
          <Trans>Upload the .mbox file from Google Takeout. Yuva needs no access to the Google account.</Trans>
        ) : (
          <Trans>
            Upload an .mbox file, or a .zip of .eml files or of a Maildir. Yuva needs no access to the mailbox.
          </Trans>
        )
      }
    >
      <Guide title={<Trans>Get the file</Trans>} {...guide} preset={preset} />
      {file ? (
        <>
          <Ready m={m} title={`${file.filename ?? t`The file`} · ${formatBytes(file.size_bytes, i18n.locale)}`} />
          {file.format && <p className="text-sm text-muted-foreground">{formatText[file.format]}</p>}
        </>
      ) : (
        canUpload && (
          <div className="flex flex-col gap-5">
            {cutOff && stored && <CutOff m={m} parts={stored.parts.length} bytes={stored.received_bytes} />}
            {state.phase === "idle" && (
              <>
                <input
                  ref={input}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    pick(e.target.files?.[0])
                    e.target.value = ""
                  }}
                />
                <Button
                  variant="outline"
                  className={cn("h-auto justify-start gap-3 border-dashed p-4 text-start", over && "border-ring")}
                  onClick={() => input.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setOver(true)
                  }}
                  onDragLeave={() => setOver(false)}
                  onDrop={(e) => {
                    e.preventDefault()
                    setOver(false)
                    pick(e.dataTransfer.files[0])
                  }}
                >
                  <FileUpIcon />
                  <span className="flex min-w-0 flex-col whitespace-normal">
                    {cutOff ? <Trans>Pick the same file again</Trans> : <Trans>Pick the file, or drop it here</Trans>}
                    <span className="font-normal text-muted-foreground">
                      {takeout ? (
                        <Trans>The .mbox file from Takeout › Mail, unzipped.</Trans>
                      ) : (
                        <Trans>
                          An .mbox file, or a .zip of .eml files, of a Maildir or of uncompressed .mbox files.
                        </Trans>
                      )}
                    </span>
                  </span>
                </Button>
                {!takeout && (
                  <SwitchField
                    id="migration-mboxo"
                    label={<Trans>The file is an older mboxo file</Trans>}
                    hint={
                      <Trans>
                        Only for mbox files from older programs that escape “From ” lines the old way. Google Takeout
                        and most apps write mboxrd, the default.
                      </Trans>
                    }
                    checked={mboxo}
                    onChange={setMboxo}
                  />
                )}
                {state.problem && (
                  <Problem
                    problem={state.problem}
                    onFresh={state.file ? () => void upload.start(state.file!, { fresh: true }) : undefined}
                  />
                )}
                <ErrorAlert
                  error={state.error}
                  onRetry={!refused && state.file ? () => void upload.start(state.file!) : undefined}
                />
                {refused && (
                  <p className="text-sm text-muted-foreground">
                    <Trans>The file's parts were deleted. Pick a corrected file to upload.</Trans>
                  </p>
                )}
              </>
            )}
            {state.phase !== "idle" && state.phase !== "done" && state.file && (
              <UploadProgress state={state} file={state.file} onStop={upload.stop} />
            )}
            <ErrorAlert error={server.error} />
          </div>
        )
      )}
    </Frame>
  )
}
