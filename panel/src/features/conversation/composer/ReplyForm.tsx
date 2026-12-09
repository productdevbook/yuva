import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, RotateCcwIcon, SendIcon } from "lucide-react"
import { Suspense, useEffect, useImperativeHandle, useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { TriggerMenu } from "@/components/TriggerMenu"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupTextarea } from "@/components/ui/input-group"
import { Kbd } from "@/components/ui/kbd"
import { Additions } from "@/features/conversation/composer/Additions"
import { useFillVariables, useReplyChoices, type ReplyChoice } from "@/features/conversation/composer/choices"
import { MAX_FILES } from "@/features/conversation/composer/fields"
import type { ReplyHandle } from "@/features/conversation/composer/handle"
import { ModeSwitch } from "@/features/conversation/composer/ModeSwitch"
import { usePlaceholder } from "@/features/conversation/composer/placeholder"
import { CC_ID, FROM_ID, RecipientLine } from "@/features/conversation/composer/RecipientLine"
import { ReplySummary } from "@/features/conversation/composer/ReplySummary"
import { EditButtons } from "@/features/conversation/composer/EditButtons"
import { SendButtons } from "@/features/conversation/composer/SendButtons"
import { SignatureRow } from "@/features/conversation/composer/SignatureRow"
import { Suggestion } from "@/features/conversation/composer/Suggestion"
import { Tools, type Tool } from "@/features/conversation/composer/Tools"
import { useInsertion } from "@/features/conversation/composer/useInsertion"
import { useMacroPreview } from "@/features/conversation/composer/useMacroPreview"
import { useReply } from "@/features/conversation/composer/useReply"
import { useReplyStatus } from "@/features/conversation/composer/useReplyStatus"
import { useTriggers } from "@/features/conversation/composer/useTriggers"
import { useCurrent } from "@/features/conversation/current"
import type { ThreadContext } from "@/features/conversation/messages/context"
import type { Message } from "@/lib/api"
import { initials } from "@/lib/format"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"
import { mod } from "@/lib/shortcuts"
import { cn } from "@/lib/utils"
import { memberName, useMemberMap } from "@/lib/workspace"

const RecipientFields = lazy(() =>
  import("@/features/conversation/composer/Recipients").then((m) => ({ default: m.RecipientFields }))
)

const still = () => undefined

function MyAvatar() {
  const me = useSession().membership.member_id
  const member = useMemberMap().get(me)
  return (
    <span
      aria-hidden
      className="mt-1 grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-medium text-primary max-sm:hidden"
    >
      {member ? initials(memberName(member)) : null}
    </span>
  )
}

function CloseButton({ body, onSendAndClose }: { body: boolean; onSendAndClose: () => void }) {
  const { c, actions } = useCurrent()
  if (c.status === "closed")
    return (
      <Button variant="outline" onClick={actions.reopen}>
        <RotateCcwIcon data-icon="inline-start" />
        <Trans>Reopen</Trans>
      </Button>
    )
  return (
    <Button variant="outline" onClick={body ? onSendAndClose : actions.close}>
      <CheckIcon data-icon="inline-start" />
      {body ? <Trans>Send and close</Trans> : <Trans>Close as done</Trans>}
    </Button>
  )
}

export function ReplyForm({
  ref,
  ctx,
  emailTo,
  undeliverable,
  suggestion,
  latest,
  fallback,
  autoFocus,
}: {
  ref: React.Ref<ReplyHandle>
  ctx: ThreadContext
  emailTo?: string
  undeliverable: boolean
  suggestion?: Message
  latest?: Message
  fallback?: { to?: string }
  autoFocus: boolean
}) {
  const { t } = useLingui()
  const { c, name, actions } = useCurrent()
  const reply = useReply({ emailTo, undeliverable, suggestion, latest })
  const { fields, set, note, blocked, sender, editing, typing, signature } = reply
  const { body, files } = fields
  const textarea = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const { focus, put, putHere, quote } = useInsertion(textarea, body, set)
  const [tool, setTool] = useState<Tool>(null)
  const [sendMenu, setSendMenu] = useState(false)
  const [preview, setPreview] = useState(false)
  const sendKeys = actions.chat ? "Enter" : `${mod}⇧↵`
  const [addressing, setAddressing] = useState(false)
  const choices = useReplyChoices(c.inbox_id)
  const fill = useFillVariables()
  const [previewMacro, macroDialog] = useMacroPreview(c.id, (macro, p) => {
    set({ mode: "message", macro: { macro, dropped: p.skipped } })
    putHere(p.body ?? "", true)
  })
  const placeholder = usePlaceholder(name, note, fallback)
  const status = useReplyStatus(reply)
  const addressed = !!emailTo && !note && !blocked
  const addressOpen = addressed && (addressing || sender.blocked || !!reply.fromFailure)
  const suggested = !!suggestion && !note && !blocked && fields.linked !== suggestion.id

  useEffect(() => {
    if (autoFocus) textarea.current?.focus()
  }, [autoFocus])

  const take = (r: ReplyChoice) => {
    if (r.kind === "canned") return fill(r.body)
    previewMacro(r.macro)
    return ""
  }
  const insert = (r: ReplyChoice) => {
    setTool(null)
    putHere(take(r), true)
  }
  const trigger = useTriggers({
    inboxId: c.inbox_id,
    note,
    value: body,
    choices,
    take,
    put,
    onMention: reply.mention,
  })
  const addFiles = (more: File[]) => set((f) => ({ files: [...f.files, ...more].slice(0, MAX_FILES) }))
  const acceptSuggestion = () => {
    if (!suggestion) return
    set({ mode: "message", body: suggestion.body, linked: suggestion.id })
    focus()
  }
  const openAddress = (id: string) => {
    if (!addressed) return
    setAddressing(true)
    requestAnimationFrame(() => document.getElementById(id)?.focus())
  }
  const openTool = (next: Tool) => {
    if (!blocked) setTool(next)
  }
  const chips = !note && (fields.articles.length > 0 || !!fields.macro || !!reply.design)
  const submit = (close: boolean) => {
    if (!body.trim() && files.length === 0 && !chips) focus()
    else if (note) reply.addNote()
    else void reply.send(close)
  }

  useImperativeHandle(ref, () => ({
    focus: (mode) => {
      if (mode) set({ mode })
      focus()
    },
    attach: () => picker.current?.click(),
    takeSuggestion: acceptSuggestion,
    quote,
    article: () => !note && openTool("article"),
    design: () => reply.designable && openTool("design"),
    addFiles: (more) => {
      addFiles(more)
      focus()
    },
    insert: (r) => {
      set({ mode: "message" })
      insert(r)
    },
    recipients: () => openAddress(CC_ID),
    signature: () => signature && set((f) => ({ unsigned: !f.unsigned })),
    sendAs: () => sender.offered && openAddress(FROM_ID),
    emoji: () => openTool("emoji"),
    insertMenu: () => openTool("insert"),
    replyAll: (all, m) => {
      set({ mode: "message", ...(all ? {} : { cc: [] }) })
      if (all && reply.copyAll(m)) setAddressing(true)
      focus()
    },
    edit: (m) => {
      reply.edit(m)
      focus()
    },
    adopt: (m) => {
      reply.adopt(m)
      focus()
    },
  }))

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || trigger.onKeyDown(e)) return
    const modified = e.metaKey || e.ctrlKey
    if (e.key === "Escape") {
      e.currentTarget.blur()
      return
    }
    if (e.key === "Tab" && !e.shiftKey && suggested && !body.trim()) acceptSuggestion()
    else if (e.altKey && e.code === "KeyD" && reply.designable) openTool("design")
    else if (e.key === "Enter" && e.altKey && !note && !editing) setSendMenu(true)
    else if (e.key === "Enter" && modified) submit(!e.shiftKey)
    else if (e.key === "Enter" && actions.chat && !e.shiftKey && !e.altKey) submit(false)
    else return
    e.preventDefault()
  }

  return (
    <div className="flex flex-col gap-2">
      {suggested && (
        <Suggestion m={suggestion} ctx={ctx} onUse={acceptSuggestion} onDiscard={() => reply.discard(suggestion)} />
      )}
      {blocked && (
        <Alert variant="destructive">
          <AlertDescription>
            <Trans>This address is undeliverable. Clear it in the contact details before you reply.</Trans>
          </AlertDescription>
        </Alert>
      )}
      <ErrorAlert error={reply.error} designed={reply.errorDesigned} />
      {addressOpen && emailTo && (
        <Suspense fallback={null}>
          <RecipientFields to={emailTo} reply={reply} />
        </Suspense>
      )}
      <div className="flex gap-3">
        <MyAvatar />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="relative overflow-hidden rounded-lg border">
            <TriggerMenu menu={trigger} />
            <div className="flex items-end border-b bg-band px-2 pt-2">
              <ModeSwitch
                mode={fields.mode}
                preview={preview}
                onPreview={() => setPreview(true)}
                onMode={(mode) => {
                  setPreview(false)
                  set({ mode })
                  requestAnimationFrame(focus)
                }}
              />
            </div>
            <InputGroup className="rounded-none border-0 shadow-none has-[[data-slot=input-group-control]:focus-visible]:ring-0">
              {(status.hint || (addressed && emailTo && !addressOpen && !editing)) && (
                <InputGroupAddon align="block-start" onClick={still} className="pb-0">
                  {addressed && emailTo && !addressOpen && !editing ? (
                    <RecipientLine to={emailTo} reply={reply} onOpen={() => openAddress(CC_ID)} />
                  ) : (
                    <span className="min-w-0 truncate text-xs">{status.hint}</span>
                  )}
                </InputGroupAddon>
              )}
              {preview ? (
                <div dir="auto" className="min-h-28 w-full px-3 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap">
                  {body.trim() || <span className="text-muted-foreground">{t`Nothing to preview`}</span>}
                </div>
              ) : (
                <InputGroupTextarea
                  {...trigger.input}
                  ref={textarea}
                  name="reply-body"
                  value={body}
                  rows={4}
                  dir="auto"
                  readOnly={blocked}
                  aria-label={note ? t`Team note` : t`Reply`}
                  placeholder={placeholder}
                  className={cn("max-h-[40svh] min-h-28 text-[15px] md:text-[15px]", note && "bg-note")}
                  onChange={(e) => {
                    set({ body: e.target.value })
                    trigger.input.onSelect(e)
                    if (note) return
                    if (e.target.value.trim()) typing.typed()
                    else typing.stop()
                  }}
                  onBlur={() => {
                    typing.stop()
                    trigger.close()
                  }}
                  onPaste={(e) => {
                    const pasted = Array.from(e.clipboardData.files)
                    if (pasted.length === 0) return
                    e.preventDefault()
                    addFiles(pasted)
                  }}
                  onKeyDown={onKeyDown}
                />
              )}
              {(files.length > 0 || chips) && <Additions reply={reply} />}
              {signature && (
                <SignatureRow
                  html={signature}
                  off={fields.unsigned}
                  onToggle={() => set({ unsigned: !fields.unsigned })}
                />
              )}
              <InputGroupAddon align="block-end" onClick={still} className="flex-wrap gap-1 border-t">
                <Tools
                  inboxId={c.inbox_id}
                  reply={reply}
                  tool={tool}
                  onTool={openTool}
                  onFiles={() => picker.current?.click()}
                  onEmoji={(emoji) => {
                    setTool(null)
                    putHere(emoji)
                  }}
                  onPick={insert}
                  onDone={() => {
                    setTool(null)
                    focus()
                  }}
                />
                <span className="truncate text-xs text-muted-foreground max-sm:hidden">
                  <Trans>
                    Drop files here. <Kbd>/</Kbd> saved replies and macros. <Kbd>{sendKeys}</Kbd> sends.
                  </Trans>
                </span>
                <span className="ml-auto truncate px-1 text-xs max-sm:hidden" aria-live="polite">
                  {status.saved}
                </span>
              </InputGroupAddon>
            </InputGroup>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {emailTo && addressed && !editing && <ReplySummary reply={reply} emailTo={emailTo} />}
            {editing ? (
              <EditButtons reply={reply} />
            ) : note ? (
              <Button onClick={() => submit(false)}>
                <Trans>Save note</Trans>
                <SendIcon data-icon="inline-end" />
              </Button>
            ) : (
              <>
                <CloseButton body={!!body.trim()} onSendAndClose={() => submit(true)} />
                <SendButtons
                  reply={reply}
                  fallback={fallback}
                  onSend={submit}
                  open={sendMenu}
                  onOpenChange={setSendMenu}
                />
              </>
            )}
          </div>
        </div>
      </div>
      {macroDialog}
      <input
        ref={picker}
        type="file"
        name="reply-files"
        multiple
        hidden
        onChange={(e) => {
          addFiles(Array.from(e.target.files ?? []))
          e.target.value = ""
        }}
      />
    </div>
  )
}
