import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { DownloadIcon, FileUpIcon } from "lucide-react"
import { useRef, useState } from "react"

import { BackButton } from "@/components/BackButton"
import { DataTable } from "@/components/DataTable"
import { ErrorAlert } from "@/components/ErrorAlert"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import { hasErrorRows, IMPORT_MAX_BYTES, isRunning, refused } from "@/features/broadcasts/importQueries"
import { ImportState } from "@/features/broadcasts/lists/import/ImportState"
import { Counts } from "@/features/broadcasts/lists/import/Review"
import { Steps } from "@/features/broadcasts/lists/import/Steps"
import { useNumber } from "@/features/broadcasts/numbers"
import { ContactColumns } from "@/features/contact/import/ContactColumns"
import {
  downloadContactErrors,
  useCancelContactImport,
  useContactImport,
  useContactImports,
  useStartContactImport,
  useUploadContactImport,
} from "@/features/contact/import/importQueries"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useAddress } from "@/hooks/use-address"
import type { ListImport } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatBytes, formatDate } from "@/lib/format"

function Upload({ onCreated }: { onCreated: (i: ListImport) => void }) {
  const { t, i18n } = useLingui()
  const input = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState("")
  const upload = useUploadContactImport()
  const max = formatBytes(IMPORT_MAX_BYTES, i18n.locale)
  const pick = (f: File | undefined) => {
    if (!f) return
    if (f.size > IMPORT_MAX_BYTES) return setProblem(t`The file is larger than ${max}. Split it into smaller files.`)
    setProblem("")
    upload.mutate(f, { onSuccess: onCreated })
  }
  return (
    <div className="flex max-w-160 flex-col gap-2">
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
        variant="outline"
        className="w-full"
        disabled={upload.isPending}
        onClick={() => input.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          pick(e.dataTransfer.files[0])
        }}
      >
        {upload.isPending ? <Spinner data-icon="inline-start" /> : <FileUpIcon data-icon="inline-start" />}
        <Trans>Pick a CSV file, or drop it here</Trans>
      </Button>
      <p className="text-sm text-muted-foreground">
        <Trans>
          Up to {max} and 100,000 rows, with a header row. Excel files in Turkish or Western encodings and columns
          separated by commas, semicolons or tabs are read as they are.
        </Trans>
      </p>
      <ErrorAlert error={problem || upload.error} />
    </div>
  )
}

function LeftOut({ imp }: { imp: ListImport }) {
  const save = useMutation({ mutationFn: () => downloadContactErrors(imp) })
  if (!hasErrorRows(imp.counts)) return null
  return (
    <div className="flex flex-col items-start gap-2">
      <Button variant="outline" onClick={() => save.mutate()} disabled={save.isPending}>
        <DownloadIcon data-icon="inline-start" />
        <Trans>Download the rows left out</Trans>
      </Button>
      <ErrorAlert error={save.error} />
    </div>
  )
}

function Stage({ imp, onCancel, cancelling }: { imp: ListImport; onCancel: () => void; cancelling: boolean }) {
  const { t } = useLingui()
  const num = useNumber()
  const [reviewing, setReviewing] = useState(false)
  const start = useStartContactImport(imp.id)
  const { counts } = imp
  if (isRunning(imp.state)) {
    const done = num(imp.rows_done)
    const total = num(imp.rows_total)
    return (
      <div role="status" className="flex max-w-160 flex-col gap-3 text-sm">
        <p className="font-medium">
          {imp.state === "validating" ? <Trans>Checking every address…</Trans> : <Trans>Importing…</Trans>}
        </p>
        <Progress
          aria-label={t`Import`}
          value={imp.state === "validating" || !imp.rows_total ? null : (imp.rows_done / imp.rows_total) * 100}
        />
        {imp.state === "importing" && (
          <p className="text-muted-foreground">
            <Trans>
              {done} of {total} rows
            </Trans>
          </p>
        )}
        <Button variant="outline" className="self-start" onClick={onCancel} disabled={cancelling}>
          <Trans>Cancel import</Trans>
        </Button>
      </div>
    )
  }
  if (imp.state === "ready" && !reviewing)
    return (
      <ContactColumns
        key={imp.updated_at}
        imp={imp}
        onNext={() => setReviewing(true)}
        onCancel={onCancel}
        cancelling={cancelling}
      />
    )
  const ready = imp.state === "ready"
  return (
    <div className="flex flex-col gap-5">
      <h2 className="font-medium">
        {ready ? (
          <Trans>What the import will do</Trans>
        ) : imp.state === "failed" ? (
          <Trans>The import failed, and nothing was added from the file.</Trans>
        ) : imp.state === "cancelled" ? (
          <Trans>Cancelled. What was added before stays.</Trans>
        ) : (
          <Trans>Import finished</Trans>
        )}
      </h2>
      {imp.error && <p className="text-sm text-destructive">{imp.error}</p>}
      <Counts
        refusals={counts}
        rows={
          ready
            ? [
                [t`New people created`, counts.valid],
                [t`Known people, empty fields filled in`, counts.existing],
              ]
            : [
                [t`New people created`, counts.created_contacts],
                [t`Known people, empty fields filled in`, counts.existing],
              ]
        }
      />
      {ready && (
        <p className="max-w-160 text-sm text-muted-foreground">
          <Trans>Nobody is subscribed to a list and nobody gets an e-mail.</Trans>{" "}
          {refused(counts) > 0 && (
            <Plural value={refused(counts)} one="# row is left out." other="# rows are left out." />
          )}
        </p>
      )}
      {!ready && <LeftOut imp={imp} />}
      <ErrorAlert error={start.error} />
      {ready && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => start.mutate()} disabled={start.isPending || counts.valid + counts.existing === 0}>
            {start.isPending && <Spinner data-icon="inline-start" />}
            <Plural value={counts.valid + counts.existing} one="Import # person" other="Import # people" />
          </Button>
          <Button variant="outline" onClick={() => setReviewing(false)}>
            <Trans>Back to columns</Trans>
          </Button>
          <Button variant="outline" onClick={onCancel} disabled={cancelling}>
            <Trans>Cancel import</Trans>
          </Button>
        </div>
      )}
    </div>
  )
}

function ImportView({ id, onDone }: { id: string; onDone: () => void }) {
  const imp = useContactImport(id)
  const cancel = useCancelContactImport(id)
  const [confirm, dialog] = useConfirm()
  const i = imp.data
  const step = !i || i.state === "validating" || i.state === "ready" ? 1 : i.state === "importing" ? 3 : 4
  const askCancel = () =>
    confirm({
      title: <Trans>Cancel this import?</Trans>,
      description: <Trans>People it already created or filled in stay.</Trans>,
      confirm: <Trans>Cancel import</Trans>,
      run: () => cancel.mutate(),
    })
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <BackButton onClick={onDone}>
          <Trans>All imports</Trans>
        </BackButton>
        {i && (
          <>
            <span className="min-w-0 truncate font-medium" dir="auto">
              {i.filename}
            </span>
            <ImportState state={i.state} />
          </>
        )}
      </div>
      {i && <Steps at={step} />}
      {i ? (
        <Stage imp={i} onCancel={askCancel} cancelling={cancel.isPending} />
      ) : imp.isPending ? (
        <RowSkeletons count={3} />
      ) : (
        <ErrorAlert error={imp.error} onRetry={() => void imp.refetch()} />
      )}
      <ErrorAlert error={cancel.error} />
      {dialog}
    </div>
  )
}

export function ContactImports() {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const { params, set } = useAddress()
  const imports = useContactImports()
  const current = params.get("import")
  if (current) return <ImportView key={current} id={current} onDone={() => set({ import: "" })} />
  const items = imports.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <div className="flex flex-col gap-6">
      <Upload onCreated={(i) => set({ import: i.id })} />
      <section className="flex flex-col gap-3">
        <h2 className="font-medium">
          <Trans>Earlier imports without a list</Trans>
        </h2>
        <ErrorAlert error={imports.error} />
        <DataTable<ListImport>
          label={t`Earlier imports without a list`}
          rows={items}
          rowKey={(i) => i.id}
          loading={imports.isPending}
          empty={<Trans>No imports yet.</Trans>}
          columns={[
            {
              key: "file",
              head: t`File`,
              text: true,
              cell: (i) => (
                <button
                  type="button"
                  dir="auto"
                  className="font-medium underline-offset-4 outline-none hover:underline focus-visible:underline"
                  onClick={() => set({ import: i.id })}
                >
                  {i.filename}
                </button>
              ),
            },
            { key: "state", head: t`Status`, text: true, cell: (i) => <ImportState state={i.state} /> },
            { key: "new", head: t`New people`, from: "sm", cell: (i) => num(i.counts.created_contacts) },
            { key: "at", head: t`Date`, from: "sm", cell: (i) => formatDate(i.created_at, i18n.locale) },
          ]}
        />
        <MoreButton query={imports} />
      </section>
    </div>
  )
}
