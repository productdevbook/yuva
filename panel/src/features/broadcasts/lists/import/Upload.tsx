import { Trans, useLingui } from "@lingui/react/macro"
import { FileSpreadsheetIcon, FileUpIcon } from "lucide-react"
import { useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { IMPORT_MAX_BYTES, useUploadImport } from "@/features/broadcasts/importQueries"
import { Steps } from "@/features/broadcasts/lists/import/ImportState"
import { ApiError, type ListImport, type MailingList } from "@/lib/api"
import { formatBytes } from "@/lib/format"
import { cn } from "@/lib/utils"

function FileField({
  file,
  error,
  onPick,
}: {
  file: File | null
  error: React.ReactNode
  onPick: (file: File | null, error: string) => void
}) {
  const { t, i18n } = useLingui()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const max = formatBytes(IMPORT_MAX_BYTES, i18n.locale)
  const size = file ? formatBytes(file.size, i18n.locale) : ""
  const pick = (f: File | undefined) => {
    if (!f) return
    if (!/\.(csv|txt|tsv)$/i.test(f.name) && f.type && !/csv|text\//.test(f.type))
      onPick(null, t`Pick a CSV file. Save a spreadsheet as CSV first.`)
    else if (f.size > IMPORT_MAX_BYTES) onPick(null, t`The file is larger than ${max}. Split it into smaller files.`)
    else onPick(f, "")
  }
  return (
    <Field
      data-invalid={!!error || undefined}
      className={cn("rounded-lg", over && "ring-2 ring-ring")}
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
      <FieldLabel htmlFor="import-file">
        <Trans>CSV file</Trans>
      </FieldLabel>
      <input
        ref={input}
        hidden
        type="file"
        accept=".csv,text/csv,text/plain"
        onChange={(e) => {
          pick(e.target.files?.[0])
          e.target.value = ""
        }}
      />
      <Button
        id="import-file"
        type="button"
        variant="outline"
        className="w-full"
        aria-invalid={!!error || undefined}
        onClick={() => input.current?.click()}
      >
        {file ? <FileSpreadsheetIcon data-icon="inline-start" /> : <FileUpIcon data-icon="inline-start" />}
        {file ? (
          <span className="truncate" dir="auto">
            {file.name}
          </span>
        ) : (
          <Trans>Pick a CSV file, or drop it here</Trans>
        )}
      </Button>
      <FieldDescription>
        {file ? (
          <Trans>{size} · pick another file</Trans>
        ) : (
          <Trans>
            Up to {max} and 100,000 rows, with a header row. Excel files in Turkish or Western encodings and columns
            separated by commas, semicolons or tabs are read as they are.
          </Trans>
        )}
      </FieldDescription>
      {error && <FieldError>{error}</FieldError>}
    </Field>
  )
}

export function Upload({
  list,
  inboxName,
  onCreated,
}: {
  list: MailingList
  inboxName: string
  onCreated: (i: ListImport) => void
}) {
  const { t } = useLingui()
  const listName = list.name
  const statement = t`Everyone in this file agreed to receive ${listName} from ${inboxName}, and I can show how and when if asked.`
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState("")
  const [source, setSource] = useState("")
  const [attested, setAttested] = useState(false)
  const [reconfirm, setReconfirm] = useState(false)
  const [touched, setTouched] = useState(false)
  const upload = useUploadImport(list.id)
  const noSource = touched && !source.trim()
  const unconfirmed = touched && !attested
  const busy = upload.error instanceof ApiError && upload.error.code === "import_running"
  return (
    <form
      className="flex max-w-160 flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        setTouched(true)
        if (!file || !source.trim() || !attested) return
        upload.mutate(
          { file, attestation: statement, consentSource: source.trim(), reconfirm },
          { onSuccess: onCreated }
        )
      }}
    >
      <Steps step={1} />
      <FieldGroup>
        <FileField
          file={file}
          error={fileError || (touched && !file && <Trans>Pick the file to import.</Trans>)}
          onPick={(f, error) => {
            upload.reset()
            setFile(f)
            setFileError(error)
          }}
        />
        <Field data-invalid={noSource || undefined}>
          <FieldLabel htmlFor="import-source">
            <Trans>Where and when did these people agree?</Trans>
          </FieldLabel>
          <Textarea
            id="import-source"
            rows={3}
            maxLength={1000}
            value={source}
            placeholder={t`Newsletter checkbox on the checkout page of our shop, 2023 to 2026`}
            onChange={(e) => setSource(e.target.value)}
            aria-invalid={noSource || undefined}
          />
          <FieldDescription>
            <Trans>Kept with every subscription from this file, as the record of their consent.</Trans>
          </FieldDescription>
          {noSource && (
            <FieldError>
              <Trans>Write where and when they agreed.</Trans>
            </FieldError>
          )}
        </Field>
        <Field orientation="horizontal" data-disabled={!list.sender_ready || undefined}>
          <Checkbox
            id="import-reconfirm"
            checked={reconfirm}
            onCheckedChange={setReconfirm}
            disabled={!list.sender_ready}
          />
          <FieldContent>
            <FieldLabel htmlFor="import-reconfirm">
              <Trans>Ask everyone to confirm again</Trans>
            </FieldLabel>
            <FieldDescription>
              {list.sender_ready ? (
                <Trans>
                  Nobody is subscribed yet: each new address gets the list’s confirmation mail, spread over days by the
                  daily sending limit, and joins only after clicking it.
                </Trans>
              ) : (
                <Trans>This list has no e-mail channel that can send, so it cannot mail a confirmation yet.</Trans>
              )}
            </FieldDescription>
          </FieldContent>
        </Field>
        <Field orientation="horizontal" data-invalid={unconfirmed || undefined}>
          <Checkbox
            id="import-attest"
            checked={attested}
            onCheckedChange={setAttested}
            aria-invalid={unconfirmed || undefined}
          />
          <FieldContent>
            <FieldLabel htmlFor="import-attest">{statement}</FieldLabel>
            {unconfirmed && (
              <FieldError>
                <Trans>Confirm the consent to import the file.</Trans>
              </FieldError>
            )}
          </FieldContent>
        </Field>
      </FieldGroup>
      <ErrorAlert error={upload.error} />
      {busy && (
        <p className="text-sm text-muted-foreground">
          <Trans>Imports run one at a time in the workspace. Try again when the other one ends.</Trans>
        </p>
      )}
      <Button type="submit" className="self-start" disabled={upload.isPending}>
        {upload.isPending && <Spinner data-icon="inline-start" />}
        {upload.isPending ? <Trans>Uploading…</Trans> : <Trans>Upload and check</Trans>}
      </Button>
    </form>
  )
}
