import { Trans, useLingui } from "@lingui/react/macro"
import { useEffect, useImperativeHandle, useRef, useState } from "react"

import { DesignBar } from "@/components/common/DesignChoice"
import { ErrorLine } from "@/components/common/ErrorLine"
import { OnBehalfNote } from "@/components/common/OnBehalf"
import { formatWhen } from "@/components/common/sendTime"
import { keyLabel, SHORTCUTS } from "@/components/common/shortcuts"
import { SignatureHtml } from "@/components/common/SignatureHtml"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { AddressFields, AddressLine } from "@/features/conversation/composer/Address"
import { AttachedArticles, AttachedFiles } from "@/features/conversation/composer/Attached"
import { CannedMenu } from "@/features/conversation/composer/CannedMenu"
import { useReplyChoices, type ReplyChoice } from "@/features/conversation/composer/choices"
import { MAX_FILES } from "@/features/conversation/composer/fields"
import type { ReplyHandle } from "@/features/conversation/composer/handle"
import { MacroChips } from "@/features/conversation/composer/MacroChips"
import { MentionMenu } from "@/features/conversation/composer/MentionMenu"
import { usePlaceholder } from "@/features/conversation/composer/placeholder"
import { EditButtons, SendButtons } from "@/features/conversation/composer/SendButtons"
import { Suggestion } from "@/features/conversation/composer/Suggestion"
import { Tools, type Tool } from "@/features/conversation/composer/Tools"
import { useInsertion } from "@/features/conversation/composer/useInsertion"
import { useReply } from "@/features/conversation/composer/useReply"
import { useTokens } from "@/features/conversation/composer/useTokens"
import { useCurrent } from "@/features/conversation/current"
import type { ThreadContext } from "@/features/conversation/messages/context"
import type { Message } from "@/lib/api"
import { cn } from "@/lib/utils"

type Props = {
  ref: React.Ref<ReplyHandle>
  ctx: ThreadContext
  emailTo?: string
  undeliverable: boolean
  suggestion?: Message
  latest?: Message
  fallback?: { to?: string }
  via?: string
  autoFocus: boolean
  onClose: () => void
}

export function ReplyForm({
  ref,
  ctx,
  emailTo,
  undeliverable,
  suggestion,
  latest,
  fallback,
  via,
  autoFocus,
  onClose,
}: Props) {
  const { t, i18n } = useLingui()
  const { c, name, actions } = useCurrent()
  const reply = useReply({ emailTo, undeliverable, suggestion, latest })
  const { fields, set, note, blocked, sender, editing, typing, signature } = reply
  const { body, files } = fields
  const textarea = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const ccInput = useRef<HTMLInputElement>(null)
  const fromInput = useRef<HTMLInputElement | HTMLSelectElement>(null)
  const { caret, setCaret, focus, put, putHere, quote } = useInsertion(textarea, body, set)
  const [tool, setTool] = useState<Tool>(null)
  const [sendMenu, setSendMenu] = useState(false)
  const [addressing, setAddressing] = useState(false)
  const choices = useReplyChoices()
  const placeholder = usePlaceholder(name, note, fallback)
  const addressed = !!emailTo && !note && !blocked
  const addressOpen = addressed && (addressing || sender.blocked || !!reply.fromFailure)
  const suggested = !!suggestion && !note && !blocked && fields.linked !== suggestion.id
  const signatureKey = keyLabel(SHORTCUTS.signature).join("")
  const names = reply.notified
  const editingWhen = editing?.scheduled_at ? formatWhen(editing.scheduled_at, i18n.locale) : ""

  useEffect(() => {
    if (autoFocus) textarea.current?.focus()
  }, [autoFocus])

  const take = (r: ReplyChoice) => {
    if (r.kind === "macro") set({ macro: { macro: r.macro, dropped: [] } })
    return r.body ?? ""
  }
  const insert = (r: ReplyChoice) => {
    setTool(null)
    putHere(take(r), true)
  }
  const tokens = useTokens({
    inboxId: c.inbox_id,
    note,
    body,
    caret,
    onCanned: (r, start) => put(take(r), start, caret),
    onMention: (m, start) => {
      const label = m.name || m.email
      reply.mention(m.id, label)
      put(`@${label} `, start, caret)
    },
  })
  const addFiles = (more: File[]) => set((f) => ({ files: [...f.files, ...more].slice(0, MAX_FILES) }))
  const acceptSuggestion = () => {
    if (!suggestion) return
    set({ mode: "message", body: suggestion.body, linked: suggestion.id })
    focus()
  }
  const openAddress = (field: React.RefObject<HTMLElement | null>) => {
    if (!addressed) return
    setAddressing(true)
    requestAnimationFrame(() => field.current?.focus())
  }
  const openTool = (next: Tool) => {
    if (blocked) return
    textarea.current?.focus()
    setTool(next)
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
    design: () => reply.designable && setTool("design"),
    addFiles: (more) => {
      addFiles(more)
      focus()
    },
    insert: (r) => {
      set({ mode: "message" })
      insert(r)
    },
    recipients: () => openAddress(ccInput),
    signature: () => signature && set((f) => ({ unsigned: !f.unsigned })),
    sendAs: () => sender.offered && openAddress(fromInput),
    emoji: () => openTool("emoji"),
    insertMenu: () => openTool("list"),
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
    if (tokens.onKeyDown(e)) return
    const done = () => e.preventDefault()
    if (e.key === "Tab" && !e.shiftKey && suggested && body.trim() === "") {
      done()
      acceptSuggestion()
    } else if (e.altKey && e.code === "KeyD" && reply.designable) {
      done()
      setTool("design")
    } else if (e.key === "Enter" && e.altKey && reply.designable && !editing) {
      done()
      setSendMenu(true)
    } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      done()
      if (note) reply.addNote()
      else void reply.send(!e.shiftKey)
    } else if (e.key === "Enter" && actions.chat && !e.shiftKey && !e.altKey && !e.nativeEvent.isComposing) {
      done()
      if (note) reply.addNote()
      else void reply.send(false)
    } else if (e.key === "Escape") {
      e.currentTarget.blur()
      if (!body.trim() && files.length === 0 && !editing) onClose()
    }
  }

  const hint = note
    ? t`The customer does not see this`
    : fallback
      ? fallback.to
        ? `${t`To`} ${fallback.to}`
        : t`It shows in their chat when they come back`
      : !emailTo && via
        ? t`Goes out through ${via}`
        : ""
  const quick =
    actions.chat && c.status !== "closed" && !note && !blocked && !editing && !body.trim()
      ? choices.filter((r) => r.body).slice(0, 3)
      : []

  return (
    <>
      {suggested && (
        <Suggestion m={suggestion} ctx={ctx} onUse={acceptSuggestion} onDiscard={() => reply.discard(suggestion)} />
      )}
      <div
        className={cn(
          "relative rounded-xl border border-input bg-card transition-colors focus-within:border-faint",
          note && "border-note-border bg-note focus-within:border-note-ink/40"
        )}
        data-testid="reply-box"
      >
        <div className="flex items-center gap-3 px-3 pt-2">
          <div role="group" aria-label={t`Message type`} className="flex shrink-0 gap-3">
            {(["message", "note"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={fields.mode === m}
                onClick={() => {
                  set({ mode: m })
                  focus()
                }}
                className={cn(
                  "rounded-sm text-small text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:font-medium aria-pressed:text-foreground",
                  note && "aria-pressed:text-note-ink"
                )}
                data-testid={`composer-tab-${m}`}
              >
                {m === "note" ? <Trans>Internal note</Trans> : <Trans>Reply</Trans>}
              </button>
            ))}
          </div>
          <span className="flex min-w-0 flex-1 justify-end">
            {addressed && emailTo && !addressOpen ? (
              <AddressLine to={emailTo} reply={reply} onOpen={() => openAddress(ccInput)} />
            ) : (
              <span className="min-w-0 truncate text-caption text-muted-foreground" data-testid="composer-hint">
                {hint}
              </span>
            )}
          </span>
        </div>
        {addressOpen && emailTo && <AddressFields to={emailTo} reply={reply} ccRef={ccInput} fromRef={fromInput} />}
        <div className="pt-1.5 empty:hidden">{!note && <OnBehalfNote inboxId={c.inbox_id} />}</div>
        {blocked && (
          <p className="m-0 px-3 pb-3 text-small text-destructive" data-testid="composer-undeliverable">
            <Trans>This address is undeliverable. Clear it in the contact details before you reply.</Trans>
          </p>
        )}
        {editing && (
          <p className="m-0 px-3 text-small text-warning" data-testid="composer-editing">
            {editing.scheduled_at ? (
              <Trans>Editing the message scheduled for {editingWhen}</Trans>
            ) : (
              <Trans>Editing a draft that could not be sent</Trans>
            )}
          </p>
        )}
        {reply.design && (
          <DesignBar
            pick={reply.design}
            onChange={(design) => set({ design })}
            conversationId={c.id}
            contactId={c.contact_id}
            body={body}
            className="px-3 pt-1"
          />
        )}
        {tokens.choices.length > 0 && (
          <CannedMenu items={tokens.choices} active={tokens.active} onPick={(r) => put(take(r), tokens.start, caret)} />
        )}
        {tokens.members.length > 0 && (
          <MentionMenu
            items={tokens.members}
            active={tokens.active}
            onPick={(m) => {
              const label = m.name || m.email
              reply.mention(m.id, label)
              put(`@${label} `, tokens.start, caret)
            }}
          />
        )}
        {!blocked && (
          <Textarea
            ref={textarea}
            name="reply-body"
            value={body}
            rows={1}
            dir="auto"
            data-testid="composer-input"
            aria-label={note ? t`Team note` : t`Reply`}
            placeholder={placeholder}
            className="max-h-vh-40 min-h-10 resize-none rounded-none border-0 bg-transparent px-3 py-2 text-reading shadow-none hover:border-0 focus-visible:ring-0 md:text-reading dark:bg-transparent"
            onChange={(e) => {
              set({ body: e.target.value })
              setCaret(e.target.selectionStart)
              tokens.rewind()
              if (note) return
              if (e.target.value.trim() === "") typing.stop()
              else typing.typed()
            }}
            onBlur={typing.stop}
            onPaste={(e) => {
              const pasted = Array.from(e.clipboardData.files)
              if (pasted.length === 0) return
              e.preventDefault()
              addFiles(pasted)
            }}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
            onKeyDown={onKeyDown}
          />
        )}
        {quick.length > 0 && (
          <div
            role="group"
            aria-label={t`Quick replies`}
            className="flex flex-wrap gap-1.5 px-3 pb-2"
            data-testid="quick-replies"
          >
            {quick.map((r) => (
              <Button
                key={`${r.kind}:${r.id}`}
                variant="line"
                size="bar"
                className="max-w-56"
                onClick={() => insert(r)}
                data-testid="quick-reply"
              >
                <span className="truncate">{r.title}</span>
              </Button>
            ))}
          </div>
        )}
        {signature && (
          <div className="flex items-start gap-3 px-3 pb-2" data-testid="composer-signature">
            <div className={cn("min-w-0 flex-1 opacity-60", fields.unsigned && "line-through opacity-40")}>
              <SignatureHtml html={signature} className="max-h-24 overflow-y-auto" />
            </div>
            <Button
              variant="faint"
              size="xs"
              aria-pressed={fields.unsigned}
              title={t`Leave your signature off this reply (${signatureKey})`}
              onClick={() => set({ unsigned: !fields.unsigned })}
              data-testid="composer-signature-toggle"
            >
              {fields.unsigned ? <Trans>Add it back</Trans> : <Trans>Leave it out</Trans>}
            </Button>
          </div>
        )}
        {note && names && (
          <p className="m-0 px-3 pb-1 text-caption text-note-ink" data-testid="composer-notify">
            <Trans>{names} will be notified</Trans>
          </p>
        )}
        <AttachedFiles files={files} onChange={(next) => set({ files: next })} />
        {!note && <AttachedArticles articles={fields.articles} onChange={(articles) => set({ articles })} />}
        {fields.macro && !note && <MacroChips pick={fields.macro} onChange={(macro) => set({ macro })} />}
        <ErrorLine error={reply.error} designed={reply.errorDesigned} className="px-3 pb-2 text-caption" />
        <input
          ref={picker}
          type="file"
          name="reply-files"
          multiple
          hidden
          data-testid="composer-files"
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []))
            e.target.value = ""
          }}
        />
        <div className="flex flex-wrap items-center gap-0.5 ps-1.5 pe-2 pb-2">
          <Tools
            reply={reply}
            tool={tool}
            onTool={setTool}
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
          <span className="flex-1" />
          <span
            className={cn(
              "me-2 text-caption",
              reply.saveState === "failed" ? "text-destructive" : "text-muted-foreground"
            )}
            aria-live="polite"
            data-testid="composer-saved"
          >
            {reply.saveState === "saving" ? (
              <Trans>Saving…</Trans>
            ) : reply.saveState === "saved" ? (
              <Trans>Saved</Trans>
            ) : reply.saveState === "failed" ? (
              <Trans>Not saved</Trans>
            ) : null}
          </span>
          {editing ? (
            <EditButtons reply={reply} />
          ) : note ? (
            <Button size="action" onClick={reply.addNote} disabled={!reply.canNote} data-testid="composer-note">
              <Trans>Add note</Trans>
            </Button>
          ) : (
            <SendButtons reply={reply} fallback={fallback} open={sendMenu} onOpenChange={setSendMenu} />
          )}
        </div>
      </div>
    </>
  )
}
