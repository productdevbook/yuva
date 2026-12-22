"use client"

import * as React from "react"
import { ArrowUpIcon, FileIcon, ImageIcon, PaperclipIcon, ScanIcon, XIcon } from "lucide-react"
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { Kbd } from "@/components/ui/kbd"
import { YuvaChatAiConsent, YuvaChatAskPerson } from "@/components/yuva-chat-ai"
import { useYuvaChatDetails, YuvaChatDetails } from "@/components/yuva-chat-details"
import type { YuvaChatState } from "@/hooks/use-yuva-chat"
import {
  acceptAttribute,
  allowsType,
  attachmentLimits,
  canAttach,
  carriesFiles,
  chatErrorText,
  defaultYuvaChatLabels,
  fileProblem,
  maxFiles,
  sizeLabel,
  type YuvaChatLabels,
} from "@/lib/yuva-chat-utils"
import { cn } from "@/lib/utils"

export interface YuvaChatComposerProps {
  chat: YuvaChatState
  labels?: Partial<YuvaChatLabels>
  locale?: string
  disabled?: boolean
  onCapture?: () => File | null | undefined | Promise<File | null | undefined>
  dropArea?: React.RefObject<HTMLElement | null>
  className?: string
}

export function YuvaChatComposer({
  chat,
  labels: custom,
  locale,
  disabled,
  onCapture,
  dropArea,
  className,
}: YuvaChatComposerProps) {
  const labels = React.useMemo(() => ({ ...defaultYuvaChatLabels, ...custom }), [custom])
  const { activeId, setDraft } = chat
  const { body, files } = chat.draft
  const [error, setError] = React.useState<unknown>(null)
  const picker = React.useRef<HTMLInputElement>(null)
  const field = React.useRef<HTMLTextAreaElement>(null)
  const form = React.useRef<HTMLFormElement>(null)
  const [dropping, setDropping] = React.useState(false)
  const [capturing, setCapturing] = React.useState(false)
  const [fileNote, setFileNote] = React.useState("")
  const details = useYuvaChatDetails(chat)
  const aiLine = React.useId()
  const latest = React.useRef<YuvaChatState | null>(null)
  React.useEffect(() => {
    latest.current = chat
    return () => {
      latest.current = null
    }
  }, [chat])
  const empty = body.trim() === "" && files.length === 0
  const limits = attachmentLimits(chat.inbox)
  const attachable = !limits || canAttach(limits)
  const takesFiles = attachable && !disabled && !details.busy

  const addFiles = (incoming: File[], conversationId = activeId) => {
    let note = ""
    const accepted = limits
      ? incoming.filter((file) => {
          const problem = fileProblem(limits, file)
          const name = file.name || "image"
          if (problem === "size") note ||= labels.fileTooLarge(name, sizeLabel(limits.max_bytes, locale))
          else if (problem === "type") note ||= labels.fileTypeNotAccepted(name)
          return !problem
        })
      : incoming
    if (files.length + accepted.length > maxFiles) note ||= labels.tooManyFiles(maxFiles)
    setFileNote(note)
    setDraft((draft) => ({ files: [...draft.files, ...accepted].slice(0, maxFiles) }), conversationId)
  }

  React.useEffect(() => {
    const area = dropArea?.current ?? form.current
    if (!area) return
    const drag = (event: DragEvent) => {
      if (!carriesFiles(event.dataTransfer)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = takesFiles ? "copy" : "none"
      setDropping(takesFiles)
    }
    const leave = (event: DragEvent) => {
      if (!area.contains(event.relatedTarget as Node | null)) setDropping(false)
    }
    const drop = (event: DragEvent) => {
      if (!carriesFiles(event.dataTransfer)) return
      event.preventDefault()
      setDropping(false)
      const dropped = Array.from(event.dataTransfer.files)
      if (dropped.length === 0 || !takesFiles) return
      addFiles(dropped)
      field.current?.focus()
    }
    area.addEventListener("dragenter", drag)
    area.addEventListener("dragover", drag)
    area.addEventListener("dragleave", leave)
    area.addEventListener("drop", drop)
    return () => {
      area.removeEventListener("dragenter", drag)
      area.removeEventListener("dragover", drag)
      area.removeEventListener("dragleave", leave)
      area.removeEventListener("drop", drop)
    }
  })

  const submit = async () => {
    if (empty || disabled || details.busy) return
    const input = { body, files }
    if (chat.asking?.before || chat.asking?.required) {
      if (!(await details.save()) || latest.current?.activeId !== activeId) return
    }
    setDraft((draft) => ({ body: "", files: draft.files.filter((file) => !input.files.includes(file)) }), activeId)
    setError(null)
    setFileNote("")
    chat.setTyping(false)
    field.current?.focus()
    try {
      await chat.send(input)
    } catch (failure) {
      setDraft(input, activeId)
      setError(failure)
    }
  }

  const submitDetails = async () => {
    if (chat.asking?.before) {
      if (empty) field.current?.focus()
      else await submit()
    } else if (await details.save()) field.current?.focus()
  }

  const capture = async () => {
    if (!onCapture) return
    setCapturing(true)
    try {
      const shot = await onCapture()
      if (shot) addFiles([shot], activeId)
    } catch (failure) {
      setError(failure)
    } finally {
      setCapturing(false)
    }
  }

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <YuvaChatAiConsent
        chat={chat}
        labels={labels}
        lineId={aiLine}
        disabled={details.busy}
        onChoose={() => field.current?.focus()}
      />
      <YuvaChatDetails
        chat={chat}
        details={details}
        labels={labels}
        onSubmit={() => void submitDetails()}
        onSkip={() => field.current?.focus()}
      />
      <form
        ref={form}
        className="relative flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <InputGroup>
          <InputGroupTextarea
            ref={field}
            rows={2}
            value={body}
            disabled={disabled}
            readOnly={details.busy}
            placeholder={labels.placeholder}
            aria-label={labels.placeholder}
            aria-describedby={chat.aiFirst ? aiLine : undefined}
            className="max-h-40 min-h-14 [field-sizing:content]"
            onChange={(event) => {
              setDraft({ body: event.target.value })
              chat.setTyping(event.target.value.trim() !== "")
            }}
            onBlur={() => chat.setTyping(false)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return
              event.preventDefault()
              void submit()
            }}
          />
          {files.length > 0 && (
            <InputGroupAddon align="block-start">
              <AttachmentGroup className="w-full">
                {files.map((file, index) => (
                  <Attachment key={`${file.name}:${index}`} state="idle" size="xs">
                    <AttachmentMedia>{file.type.startsWith("image/") ? <ImageIcon /> : <FileIcon />}</AttachmentMedia>
                    <AttachmentContent>
                      <AttachmentTitle>{file.name}</AttachmentTitle>
                      <AttachmentDescription>{sizeLabel(file.size, locale)}</AttachmentDescription>
                    </AttachmentContent>
                    <AttachmentActions>
                      <AttachmentAction
                        type="button"
                        aria-label={`${labels.remove}: ${file.name}`}
                        disabled={details.busy}
                        onClick={() => setDraft((draft) => ({ files: draft.files.filter((_, at) => at !== index) }))}
                      >
                        <XIcon />
                      </AttachmentAction>
                    </AttachmentActions>
                  </Attachment>
                ))}
              </AttachmentGroup>
            </InputGroupAddon>
          )}
          <InputGroupAddon align="block-end">
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              accept={limits ? acceptAttribute(limits) : undefined}
              onChange={(event) => {
                const picked = Array.from(event.target.files ?? [])
                event.target.value = ""
                addFiles(picked)
              }}
            />
            {attachable && (
              <InputGroupButton
                size="icon-sm"
                aria-label={labels.attach}
                disabled={!takesFiles}
                onClick={() => picker.current?.click()}
              >
                <PaperclipIcon />
              </InputGroupButton>
            )}
            {onCapture && (!limits || (canAttach(limits) && allowsType(limits, "image/png"))) && (
              <InputGroupButton
                size="icon-sm"
                aria-label={labels.screenshot}
                disabled={!takesFiles || capturing}
                onClick={() => void capture()}
              >
                <ScanIcon />
              </InputGroupButton>
            )}
            <InputGroupText className="ms-auto hidden text-xs sm:flex">
              <Kbd>{labels.enterKey}</Kbd>
              {labels.toSend}
            </InputGroupText>
            <InputGroupButton
              type="submit"
              variant="default"
              size="icon-sm"
              className="max-sm:ms-auto"
              aria-label={labels.send}
              disabled={disabled || empty || details.held}
            >
              <ArrowUpIcon />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        {dropping && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-primary bg-background p-3 text-center text-sm font-medium text-foreground">
            <PaperclipIcon aria-hidden className="size-4" />
            {labels.dropFiles}
          </div>
        )}
        {fileNote && (
          <p role="alert" className="text-xs text-destructive">
            {fileNote}
          </p>
        )}
        {error !== null && (
          <p role="alert" className="text-xs text-destructive">
            {chatErrorText(error, labels)}
          </p>
        )}
      </form>
      <YuvaChatAskPerson chat={chat} labels={labels} onAsk={() => field.current?.focus()} />
    </div>
  )
}
