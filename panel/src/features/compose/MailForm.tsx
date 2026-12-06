import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, ChevronLeftIcon, LayoutTemplateIcon, PaperclipIcon, Trash2Icon } from "lucide-react"
import { useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { useLaterTime } from "@/components/useLaterTime"
import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ui/button-group"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from "@/components/ui/input-group"
import { FromFields, ToFields } from "@/features/compose/MailFields"
import { useMail } from "@/features/compose/useMail"
import { useSendMail } from "@/features/compose/useSendMail"
import { column } from "@/features/conversation/column"
import { AttachedFiles } from "@/features/conversation/composer/Attached"
import { MAX_FILES } from "@/features/conversation/composer/fields"
import { SignatureRow } from "@/features/conversation/composer/SignatureRow"
import { ToolPopover } from "@/features/conversation/composer/Tools"
import { Files } from "@/features/conversation/messages/Files"
import { DesignChip } from "@/features/conversation/composer/DesignChip"
import { DesignMenu } from "@/features/conversation/composer/DesignMenu"
import { useMySignatures } from "@/features/settings/queries"
import type { DraftItem } from "@/lib/api"
import { alt, mod } from "@/lib/shortcuts"
import { cn } from "@/lib/utils"

export function MailForm({ boxes, draft, onClose }: { boxes?: string[]; draft?: DraftItem; onClose: () => void }) {
  const { t } = useLingui()
  const state = useMail(boxes, draft)
  const { mail, set, stored, sendable } = state
  const { busy, error, asking, keepWriting, send, close, discard } = useSendMail(state, onClose)
  const signature = useMySignatures().data?.find((s) => s.inbox_id === mail.inboxId)?.html
  const picker = useRef<HTMLInputElement>(null)
  const [designing, setDesigning] = useState(false)
  const [menu, setMenu] = useState(false)
  const later = useLaterTime({
    title: <Trans>Send later</Trans>,
    confirm: <Trans>Schedule</Trans>,
    onPick: (at) => void send(at),
  })
  const addFiles = (more: File[]) => !draft && set({ files: [...mail.files, ...more].slice(0, MAX_FILES) })
  const saved = { saving: t`Saving…`, saved: t`Saved`, failed: t`Not saved`, idle: "" }[stored.state]
  const onKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement
    if (e.defaultPrevented || !e.currentTarget.contains(target) || target.ariaExpanded === "true") return
    if (e.key === "Escape") void close()
    else if (e.altKey && e.code === "KeyD") setDesigning(true)
    else if (e.key === "Enter" && e.altKey) setMenu(sendable)
    else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send()
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  return (
    <section aria-label={t`New message`} className="flex min-h-0 flex-1 flex-col" onKeyDown={onKeyDown}>
      <header className="flex shrink-0 items-center gap-1 border-b px-3 py-2">
        <Button variant="ghost" size="icon-sm" onClick={() => void close()} aria-label={t`Back to the list`}>
          <ChevronLeftIcon className="rtl:rotate-180" />
        </Button>
        <h1 className="min-w-0 flex-1 truncate px-1 font-medium">
          {draft ? <Trans>Draft</Trans> : <Trans>New message</Trans>}
        </h1>
        <span className="text-sm text-muted-foreground" aria-live="polite">
          {saved}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => void discard()}
          disabled={busy}
          aria-label={t`Discard`}
          title={t`Discard`}
        >
          <Trash2Icon />
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <FieldGroup className={cn(column, "gap-4 py-4")}>
          <FromFields state={state} locked={!!draft} />
          <ToFields state={state} />
          <Field>
            <FieldLabel htmlFor="mail-subject">
              <Trans>Subject</Trans>
            </FieldLabel>
            <Input
              id="mail-subject"
              value={mail.subject}
              maxLength={500}
              onChange={(e) => set({ subject: e.target.value })}
            />
          </Field>
          <InputGroup>
            <InputGroupTextarea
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
                addFiles(pasted)
              }}
            />
            {(mail.files.length > 0 || mail.design) && (
              <InputGroupAddon align="block-end" className="flex-wrap" onClick={() => undefined}>
                <AttachedFiles files={mail.files} onChange={(files) => set({ files })} />
                {mail.design && (
                  <DesignChip
                    pick={mail.design}
                    onChange={(design) => set({ design })}
                    conversationId={stored.conversationId}
                    body={mail.body}
                  />
                )}
              </InputGroupAddon>
            )}
            {signature && !draft && !mail.design && (
              <SignatureRow html={signature} off={mail.unsigned} onToggle={() => set({ unsigned: !mail.unsigned })} />
            )}
            <InputGroupAddon align="block-end" className="gap-1" onClick={() => undefined}>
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
              <span className="flex-1" />
              <ButtonGroup aria-label={t`Send`}>
                <Button
                  size="sm"
                  disabled={!sendable || busy}
                  onClick={() => void send()}
                  title={`${t`Send`} (${mod}↵)`}
                >
                  <Trans>Send</Trans>
                </Button>
                <DropdownMenu open={menu} onOpenChange={setMenu}>
                  <DropdownMenuTrigger
                    render={<Button size="icon-sm" />}
                    disabled={!sendable || busy}
                    aria-label={t`More ways to send`}
                  >
                    <ChevronDownIcon />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent side="top" align="end" className="w-64">
                    {later.items}
                  </DropdownMenuContent>
                </DropdownMenu>
              </ButtonGroup>
            </InputGroupAddon>
          </InputGroup>
          <Files items={state.kept} />
          {state.crowded && (
            <FieldError>
              <Trans>
                A mail in a design goes to one person: remove the other recipients and the Cc, or send it without the
                design.
              </Trans>
            </FieldError>
          )}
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
