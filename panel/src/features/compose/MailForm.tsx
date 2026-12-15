import { Trans, useLingui } from "@lingui/react/macro"
import {
  CalendarIcon,
  ChevronLeftIcon,
  EllipsisIcon,
  LayoutTemplateIcon,
  PaperclipIcon,
  SendIcon,
  Trash2Icon,
  TypeIcon,
} from "lucide-react"
import { useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { MailPreview } from "@/components/mail/MailPreview"
import { useLaterTime } from "@/components/useLaterTime"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { FieldError, FieldGroup } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from "@/components/ui/input-group"
import { FromFields, Row, ToFields } from "@/features/compose/MailFields"
import { MailSide } from "@/features/compose/MailSide"
import { useMail } from "@/features/compose/useMail"
import { mailText } from "@/features/compose/post"
import { useSendMail } from "@/features/compose/useSendMail"
import { AttachedFiles } from "@/features/conversation/composer/Attached"
import { dropFile, takeFiles } from "@/features/conversation/composer/files"
import { FormatRow, formatKey } from "@/features/conversation/composer/FormatRow"
import { MailSize, useMailProblemText } from "@/features/conversation/composer/MailSize"
import { SignatureRow } from "@/features/conversation/composer/SignatureRow"
import { ToolPopover } from "@/features/conversation/composer/Tools"
import { Files } from "@/features/conversation/messages/Files"
import { DesignChip } from "@/features/conversation/composer/DesignChip"
import { DesignMenu } from "@/features/conversation/composer/DesignMenu"
import { format, type Format } from "@/features/public/writing/markdown"
import { useMySignatures } from "@/features/settings/queries"
import type { DraftItem } from "@/lib/api"
import { alt, mod } from "@/lib/shortcuts"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

export function MailForm({ boxes, draft, onClose }: { boxes?: string[]; draft?: DraftItem; onClose: () => void }) {
  const { t } = useLingui()
  const state = useMail(boxes, draft)
  const { mail, set, stored, sendable, formats, problem } = state
  const problemText = useMailProblemText()
  const textarea = useRef<HTMLTextAreaElement>(null)
  const [preview, setPreview] = useState(false)
  const [formatting, setFormatting] = useState(false)
  const text = mailText({ body: mail.body, markdown: false }, state.kept.length + mail.files.length)
  const { busy, error, asking, keepWriting, send, close, discard } = useSendMail(state, onClose)
  const signature = useMySignatures().data?.find((s) => s.inbox_id === mail.inboxId)?.html
  const picker = useRef<HTMLInputElement>(null)
  const [designing, setDesigning] = useState(false)
  const [menu, setMenu] = useState(false)
  const [when, setWhen] = useState<Date | null>(null)
  const later = useLaterTime({
    title: <Trans>Send later</Trans>,
    confirm: <Trans>Schedule</Trans>,
    onPick: (at) => void send(at),
  })
  const full = () => {
    if (draft) toast(t`This draft keeps the files it has. To attach others, discard it and write a new one.`)
    return !!draft
  }
  const addFiles = (more: File[]) => {
    if (more.length > 0 && !full()) set((f) => ({ files: takeFiles(f.files, more).files }))
  }
  const addToText = (more: File[]) => {
    if (!formats) return addFiles(more)
    if (full()) return
    const el = textarea.current
    const { files, marks } = takeFiles(mail.files, more)
    const start = el?.selectionStart ?? mail.body.length
    const end = el?.selectionEnd ?? start
    set({ files, body: mail.body.slice(0, start) + marks + mail.body.slice(marks ? end : start) })
    if (marks) requestAnimationFrame(() => el?.setSelectionRange(start + marks.length, start + marks.length))
  }
  const onFormat = (kind: Format) => {
    if (textarea.current && formats) format(textarea.current, kind)
  }
  const saved = { saving: t`Saving…`, saved: t`Saved`, failed: t`Not saved`, idle: "" }[stored.state]
  const onKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement
    if (e.defaultPrevented || !e.currentTarget.contains(target) || target.ariaExpanded === "true") return
    if (e.key === "Escape") void close()
    else if (e.altKey && e.code === "KeyD") setDesigning(true)
    else if (e.key === "Enter" && e.altKey) setMenu(sendable)
    else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send(when ?? undefined)
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  return (
    <section aria-label={t`New message`} className="flex flex-1 flex-col" onKeyDown={onKeyDown}>
      <div className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur">
        <div className="flex min-h-12 items-center gap-2 px-2 py-1.5 md:px-4 lg:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="size-10 md:hidden"
            onClick={() => void close()}
            aria-label={t`Back to the list`}
          >
            <ChevronLeftIcon className="size-5 rtl:rotate-180" />
          </Button>
          <nav aria-label={t`Breadcrumb`} className="flex min-w-0 flex-1 items-center gap-2 text-sm">
            <button
              type="button"
              className="shrink-0 text-muted-foreground hover:text-foreground max-md:hidden"
              onClick={() => void close()}
            >
              <Trans>Inbox</Trans>
            </button>
            <span aria-hidden className="text-muted-foreground/60 max-md:hidden">
              /
            </span>
            <h1 aria-current="page" className="min-w-0 truncate font-medium">
              {draft ? <Trans>Draft</Trans> : <Trans>New message</Trans>}
            </h1>
            {saved && (
              <span
                className="shrink-0 rounded-full bg-muted px-2 text-xs leading-5 text-muted-foreground"
                aria-live="polite"
              >
                {saved}
              </span>
            )}
          </nav>
          <DropdownMenu open={menu} onOpenChange={setMenu}>
            <DropdownMenuTrigger
              render={<Button variant="outline" className="max-md:hidden" />}
              disabled={!sendable || busy}
            >
              <CalendarIcon data-icon="inline-start" />
              <Trans>Send later</Trans>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              {later.items}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            className="max-md:h-10"
            disabled={!sendable || busy}
            onClick={() => void send(when ?? undefined)}
            title={`${t`Send`} (${mod}↵)`}
          >
            <SendIcon data-icon="inline-start" />
            {when ? <Trans>Schedule</Trans> : <Trans>Send</Trans>}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon" className="max-md:size-10" aria-label={t`More actions`} />}
            >
              <EllipsisIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem variant="destructive" disabled={busy} onClick={() => void discard()}>
                <Trash2Icon />
                <Trans>Discard</Trans>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div className="mx-auto grid w-full max-w-6xl items-start gap-6 px-4 py-6 md:px-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-10">
        <FieldGroup className="min-w-0 gap-4">
          <div className="flex flex-col overflow-hidden rounded-lg border">
            <FromFields state={state} locked={!!draft} />
            <ToFields state={state} />
            <Row label={<Trans>Subject</Trans>} htmlFor="mail-subject">
              <Input
                id="mail-subject"
                value={mail.subject}
                maxLength={500}
                className="border-0 bg-transparent px-0 font-medium shadow-none focus-visible:ring-0 dark:bg-transparent"
                onChange={(e) => set({ subject: e.target.value })}
              />
            </Row>
            <InputGroup className="rounded-none border-0 shadow-none has-[[data-slot=input-group-control]:focus-visible]:ring-0">
              {formats && !preview && (
                <InputGroupAddon
                  align="block-start"
                  onClick={() => undefined}
                  className={cn("py-0 pt-1", !formatting && "max-sm:hidden")}
                >
                  <FormatRow onFormat={onFormat} />
                </InputGroupAddon>
              )}
              {preview ? (
                <div dir="auto" className="min-h-50 w-full px-3 py-2.5 text-[15px] leading-relaxed">
                  {!mail.body.trim() ? (
                    <span className="text-muted-foreground">{t`Nothing to preview`}</span>
                  ) : mail.markdown ? (
                    <MailPreview body={mail.body} files={mail.files} kept={state.kept} />
                  ) : (
                    <div className="whitespace-pre-wrap">{text}</div>
                  )}
                </div>
              ) : (
                <InputGroupTextarea
                  ref={textarea}
                  name="mail-body"
                  aria-label={t`Message`}
                  placeholder={t`Write your mail…`}
                  value={mail.body}
                  maxLength={65536}
                  dir="auto"
                  className="min-h-50"
                  onChange={(e) => set({ body: e.target.value })}
                  onPaste={(e) => {
                    const pasted = Array.from(e.clipboardData.files)
                    if (pasted.length === 0) return
                    e.preventDefault()
                    addToText(pasted)
                  }}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes("Files")) e.preventDefault()
                  }}
                  onDrop={(e) => {
                    const dropped = Array.from(e.dataTransfer.files)
                    if (dropped.length === 0) return
                    e.preventDefault()
                    addToText(dropped)
                  }}
                  onKeyDown={(e) => {
                    const kind = formats && !e.nativeEvent.isComposing ? formatKey(e) : undefined
                    if (!kind) return
                    e.preventDefault()
                    e.stopPropagation()
                    onFormat(kind)
                  }}
                />
              )}
              {(mail.files.length > 0 || mail.design) && (
                <InputGroupAddon align="block-end" className="flex-wrap" onClick={() => undefined}>
                  <AttachedFiles files={mail.files} onRemove={(i) => set((f) => dropFile(f, i))} />
                  <MailSize files={mail.files} />
                  {mail.design && (
                    <DesignChip
                      pick={mail.design}
                      onChange={(design) => set({ design })}
                      conversationId={stored.conversationId}
                      body={text}
                    />
                  )}
                </InputGroupAddon>
              )}
              {signature && !draft && !mail.design && (
                <SignatureRow html={signature} off={mail.unsigned} onToggle={() => set({ unsigned: !mail.unsigned })} />
              )}
              <InputGroupAddon align="block-end" className="gap-1" onClick={() => undefined}>
                {formats && !preview && (
                  <InputGroupButton
                    size="icon-sm"
                    className="sm:hidden"
                    aria-label={t`Formatting`}
                    aria-expanded={formatting}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setFormatting(!formatting)}
                  >
                    <TypeIcon />
                  </InputGroupButton>
                )}
                {!draft && (
                  <InputGroupButton
                    size="icon-sm"
                    aria-label={t`Attach files`}
                    title={t`Attach files`}
                    onClick={() => picker.current?.click()}
                  >
                    <PaperclipIcon />
                  </InputGroupButton>
                )}
                <ToolPopover
                  label={t`Send in an e-mail design`}
                  keys={`${alt} D`}
                  icon={<LayoutTemplateIcon />}
                  open={designing}
                  onOpenChange={setDesigning}
                  flush
                >
                  <DesignMenu
                    inboxId={mail.inboxId}
                    onPick={(design) => {
                      set({ design })
                      setDesigning(false)
                    }}
                  />
                </ToolPopover>
                <InputGroupButton
                  size="sm"
                  className="ml-auto"
                  aria-pressed={preview}
                  variant={preview ? "secondary" : "ghost"}
                  onClick={() => setPreview(!preview)}
                >
                  <Trans>Preview</Trans>
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </div>
          <Files items={state.kept} />
          {state.crowded && (
            <FieldError>
              <Trans>
                A mail in a design goes to one person: remove the other recipients and the Cc, or send it without the
                design.
              </Trans>
            </FieldError>
          )}
          <ErrorAlert error={problemText(problem)} />
          <ErrorAlert error={error} designed={!!mail.design} />
          {asking && (
            <div role="alert" className="flex flex-wrap items-center gap-2">
              <span className="min-w-60 flex-1">
                <Trans>This mail needs a recipient, a subject and some text before it can be kept as a draft.</Trans>
              </span>
              <Button variant="ghost" size="sm" onClick={keepWriting}>
                <Trans>Keep writing</Trans>
              </Button>
              <Button variant="outline" size="sm" onClick={() => void discard()}>
                <Trans>Discard</Trans>
              </Button>
            </div>
          )}
        </FieldGroup>
        <MailSide
          when={when}
          onWhen={setWhen}
          saved={stored.state === "saved"}
          busy={busy}
          onDiscard={() => void discard()}
          design={mail.design}
          onDesign={(design) => set({ design })}
          conversationId={stored.conversationId}
          body={text}
        />
      </div>
      {later.dialog}
      <input
        ref={picker}
        type="file"
        name="mail-files"
        multiple
        hidden
        onChange={(e) => {
          addFiles(Array.from(e.target.files ?? []))
          e.target.value = ""
        }}
      />
    </section>
  )
}
