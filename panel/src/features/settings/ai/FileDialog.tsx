import { Trans, useLingui } from "@lingui/react/macro"
import { FileUpIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { LanguagePicker } from "@/components/LanguagePicker"
import { KeyValues } from "@/components/SettingsBlocks"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { Progress } from "@/components/ui/progress"
import { LinkForm } from "@/features/linking/LinkForm"
import { AudienceField } from "@/features/settings/ai/AudienceField"
import { changedDocument, readingCost, titleOf, type ReadingCost } from "@/features/settings/ai/changes"
import { CostForm } from "@/features/settings/ai/CostForm"
import { ToldText } from "@/features/settings/ai/DocumentState"
import { useAi, useAiDocumentMutations } from "@/features/settings/ai/queries"
import { PROVIDERS, useAiError } from "@/features/settings/ai/text"
import { FieldRow, TextField } from "@/features/settings/inputs"
import type { AiAudience, AiDocument } from "@/lib/api"
import { formatBytes } from "@/lib/format"
import { useUnsaved } from "@/lib/unsaved"
import { cn } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

const MAX_BYTES = 10 * 1024 * 1024
const TITLE_LEAST = 3
const ACCEPT = ".pdf,.docx,.md,.markdown,.txt,.html,.htm"

const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name)

function FilePick({ file, error, onPick }: { file?: File; error?: string; onPick: (file: File) => void }) {
  const { i18n } = useLingui()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const max = formatBytes(MAX_BYTES, i18n.locale)
  const pick = (files: FileList | null) => files?.[0] && onPick(files[0])
  return (
    <FieldRow
      id="document-file"
      label={<Trans>File</Trans>}
      error={error}
      hint={<Trans>PDF, Word (.docx), Markdown, text or HTML, up to {max}.</Trans>}
    >
      <input
        ref={input}
        hidden
        type="file"
        accept={ACCEPT}
        onChange={(e) => {
          pick(e.target.files)
          e.target.value = ""
        }}
      />
      <Button
        id="document-file"
        type="button"
        variant="outline"
        className={cn("w-full justify-start border-dashed max-sm:h-10", over && "border-ring")}
        aria-invalid={!!error || undefined}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          pick(e.dataTransfer.files)
        }}
      >
        <FileUpIcon data-icon="inline-start" />
        {file ? (
          <span className="truncate" dir="auto">
            {file.name}
          </span>
        ) : (
          <Trans>Pick the file, or drop it here</Trans>
        )}
      </Button>
    </FieldRow>
  )
}

export function FileDialog({
  inboxId,
  replaces,
  onClose,
}: {
  inboxId: string
  replaces?: AiDocument
  onClose: () => void
}) {
  const { t } = useLingui()
  const errorText = useAiError()
  const { upload } = useAiDocumentMutations(inboxId, replaces?.id ?? "")
  const inbox = useInboxes().data?.find((i) => i.id === inboxId)
  const ai = useAi().data
  const provider = ai?.connection && PROVIDERS[ai.connection.provider].name
  const [base, setBase] = useState(replaces)
  const [file, setFile] = useState<File>()
  const [typed, setTyped] = useState<string>()
  const [picked, setPicked] = useState("")
  const [audience, setAudience] = useState<AiAudience | "">("")
  const [cost, setCost] = useState<ReadingCost>()
  const [sent, setSent] = useState(0)
  const running = useRef<AbortController>(null)
  useEffect(() => () => running.current?.abort(), [])
  useUnsaved(upload.isPending)

  const title = typed ?? (file ? titleOf(file.name) : "")
  const locale = picked || inbox?.default_locale || ""
  const pdf = !!file && isPdf(file)
  const wrong = !file
    ? undefined
    : file.size > MAX_BYTES
      ? t`The file is too large.`
      : pdf && ai && !provider
        ? t`Connect Claude or OpenAI first.`
        : undefined
  const named = [...title.trim()].length >= TITLE_LEAST
  const ready = !!file && !wrong && (!!replaces || (named && !!audience))
  const change = <T,>(set: (value: T) => void) => {
    return (value: T) => {
      upload.reset()
      set(value)
    }
  }
  const send = (confirmed?: number) => {
    if (!file) return
    const ctl = new AbortController()
    running.current = ctl
    setSent(0)
    upload.mutate(
      {
        file,
        signal: ctl.signal,
        onProgress: setSent,
        fields: {
          ...(!replaces && { title: title.trim(), audience, ...(locale && { locale }) }),
          ...(confirmed !== undefined && { confirm_cost_usd: String(confirmed) }),
        },
      },
      {
        onSuccess: onClose,
        onError: (err) => {
          setCost(readingCost(err))
          setBase((was) => changedDocument(err) ?? was)
        },
      }
    )
  }
  const name = file?.name ?? ""
  const progress = upload.isPending && <Progress value={Math.floor(sent * 100)} aria-label={t`Upload of ${name}`} />
  const sentTo = provider && <Trans>The pages of a PDF are sent to {provider}, which writes out their text.</Trans>

  if (cost)
    return (
      <CostForm
        key="cost"
        filename={name}
        cost={cost}
        busy={upload.isPending}
        onClose={() => {
          running.current?.abort()
          upload.reset()
          setCost(undefined)
        }}
        onSubmit={() => send(cost.usd)}
      >
        {progress}
      </CostForm>
    )
  return (
    <LinkForm
      key="file"
      title={replaces ? <Trans>Replace file</Trans> : <Trans>Add file</Trans>}
      description={
        replaces ? (
          <Trans>The agent stops using the old text at once.</Trans>
        ) : (
          <Trans>The agent may use its text. The file itself is never sent to customers.</Trans>
        )
      }
      submit={replaces ? <Trans>Replace file</Trans> : <Trans>Add file</Trans>}
      ready={ready}
      busy={upload.isPending}
      error={
        readingCost(upload.error)
          ? undefined
          : changedDocument(upload.error)
            ? t`Someone changed this text. Check it again.`
            : errorText(upload.error)
      }
      onClose={onClose}
      onSubmit={() => send()}
    >
      <FieldGroup inert={upload.isPending}>
        {base && <KeyValues rows={[[t`Who may be told`, <ToldText key="audience" told={base.audience} />]]} />}
        <FilePick file={file} error={wrong} onPick={change(setFile)} />
        {pdf && sentTo && <p className="text-[13px] text-muted-foreground">{sentTo}</p>}
        {!replaces && (
          <>
            <TextField
              id="document-title"
              label={<Trans>Title</Trans>}
              dir="auto"
              maxLength={200}
              value={title}
              error={!!title.trim() && !named && <Trans>Enter a title of at least 3 characters.</Trans>}
              onChange={change(setTyped)}
            />
            <FieldRow id="document-language" label={<Trans>Language</Trans>}>
              <LanguagePicker id="document-language" label={t`Language`} value={locale} onChange={change(setPicked)} />
            </FieldRow>
            <AudienceField id="document-audience" value={audience} onChange={change(setAudience)} />
          </>
        )}
      </FieldGroup>
      {progress}
    </LinkForm>
  )
}
