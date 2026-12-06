import { Trans, useLingui } from "@lingui/react/macro"
import { ClockIcon, PaperclipIcon, XIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router"

import { Kbd, toast } from "@/components/common"
import { DetailLayout } from "@/components/common/DetailLayout"
import { PageHeader } from "@/components/shell/PageHeader"
import { DesignBar, DesignButton } from "@/components/common/DesignChoice"
import {
  designFields,
  designPatch,
  pickKey,
  pickOf,
  isDesignError,
  useDesignBlocked,
  type DesignPick,
} from "@/components/common/designChoice"
import { AddressChips } from "@/components/common/AddressChips"
import {
  catchAllDomain,
  FromField,
  FromPicker,
  fromProblem,
  sendingAddress,
  useOwnSenders,
} from "@/components/common/FromPicker"
import { OnBehalfNote } from "@/components/common/OnBehalf"
import { SendLaterMenu } from "@/components/common/SendLater"
import { formatWhen } from "@/components/common/sendTime"
import { alt, mod } from "@/components/common/shortcuts"
import { SignatureHtml } from "@/components/common/SignatureHtml"
import { formatBytes, useErrorText } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { MAX_FILES } from "@/features/conversation/composer/fields"
import { FileThumb } from "@/features/conversation/composer/FileThumb"
import { useSuggestions } from "@/features/conversation/composer/useSuggestions"
import { useMySignatures } from "@/features/settings/signature/queries"
import { useLatest } from "@/hooks/use-latest"
import { api, ApiError, unwrap, type DraftItem } from "@/lib/api"
import { writesMailbox } from "@/lib/mailbox"
import { cn, newId } from "@/lib/utils"
import { useChannelMap, useInboxes } from "@/lib/workspace"

const MAX_RECIPIENTS = 50
const EMAIL = /[^\s@,;<>"()]+@[^\s@,;<>"()]+\.[^\s@,;<>"()]+/
const AUTOSAVE_MS = 1500

type Draft = {
  inboxId: string
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  body: string
  files: File[]
  signature: boolean
  clientId: string
  channelId?: string
  from?: string
  design?: DesignPick
}

function post({ files, ...d }: Draft) {
  const body = {
    inbox_id: d.inboxId,
    to: d.to,
    cc: d.cc,
    bcc: d.bcc,
    subject: d.subject.trim(),
    body: d.body.trim() || undefined,
    signature: d.signature ? undefined : false,
    draft: true,
    client_id: d.clientId,
    channel_id: d.channelId,
    from_address: d.from || undefined,
    ...designFields(d.design),
  }
  if (files.length === 0) return unwrap(api.POST("/v1/conversations/mail", { body }))
  return unwrap(
    api.POST("/v1/conversations/mail", {
      body: { ...body, files: [] },
      bodySerializer: () => {
        const form = new FormData()
        for (const [k, v] of Object.entries(body)) {
          if (Array.isArray(v)) for (const x of v) form.append(k, String(x))
          else if (v !== undefined) form.append(k, String(v))
        }
        for (const f of files) form.append("files", f, f.name)
        return form
      },
    })
  )
}

function failedAddress(error: unknown) {
  if (!(error instanceof ApiError) || error.code !== "email_undeliverable") return undefined
  return EMAIL.exec(error.detail ?? "")?.[0].toLowerCase()
}

const FROM_ERRORS = ["from_not_allowed", "email_no_sender"]

function fromError(error: unknown) {
  return error instanceof ApiError && error.code && FROM_ERRORS.includes(error.code) ? error : undefined
}

function ComposeError({ error }: { error: unknown }) {
  const text = useErrorText()
  const address = failedAddress(error)
  if (!error) return null
  if (address)
    return (
      <p role="alert" className="text-caption text-destructive" data-testid="compose-error">
        <Trans>{address} bounced or complained before. Remove it, or clear it on its contact to write to it.</Trans>
      </p>
    )
  const detail =
    error instanceof ApiError && (error.code === "validation_failed" || error.code === "from_not_allowed")
      ? error.detail
      : undefined
  return (
    <p role="alert" className="text-caption text-destructive" data-testid="compose-error">
      {detail ?? text(error)}
    </p>
  )
}

const toggleClass =
  "rounded-md px-1.5 py-0.5 text-caption text-faint outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"

type Saved = {
  id: string
  conversationId: string
  inboxId: string
  structure: string
  fields: string
  body: string
  from: string
}

type SaveState = "idle" | "saving" | "saved" | "failed"

export function Compose({
  boxes,
  onClose,
  draft,
  backLabel,
}: {
  boxes?: string[]
  onClose: () => void
  draft?: DraftItem
  backLabel: string
}) {
  const { t, i18n } = useLingui()
  const errorText = useErrorText()
  const navigate = useNavigate()
  const inboxes = useInboxes().data
  const channels = useChannelMap()
  const reopened = !!draft
  const options = useMemo(() => {
    const withEmail = new Set([...channels.values()].filter((c) => c.kind === "email").map((c) => c.inbox_id))
    const usable = (inboxes ?? []).filter((i) => withEmail.has(i.id) && writesMailbox(i))
    return [...usable.filter((i) => i.purpose === "mail"), ...usable.filter((i) => i.purpose !== "mail")]
  }, [inboxes, channels])
  const [picked, setPicked] = useState<string | undefined>(draft?.conversation.inbox_id)
  const inboxId = picked ?? (options.find((i) => boxes?.includes(i.id)) ?? options[0])?.id
  const [pickedFrom, setPickedFrom] = useState("")
  const [fromTyped, setFromTyped] = useState<string | null>(draft?.draft.draft_from_address ?? null)
  const inboxChannels = useMemo(
    () => [...channels.values()].filter((c) => c.kind === "email" && c.inbox_id === inboxId),
    [channels, inboxId]
  )
  const sendChannel =
    inboxChannels.find((c) => c.email?.smtp && !catchAllDomain(c)) ?? inboxChannels.find((c) => c.email?.smtp)
  const domain = catchAllDomain(sendChannel)
  const senders = useOwnSenders(sendChannel && domain ? [sendChannel.id] : inboxChannels.map((c) => c.id))
  const sender = domain ? undefined : senders.find((a) => a.address === pickedFrom)
  const senderChannel = sender && inboxChannels.find((c) => sender.usable_channel_ids.includes(c.id))
  const ownAddresses = senders.map((a) => a.address.toLowerCase())
  const channelFrom = sendChannel?.email?.from_address?.toLowerCase() ?? ""
  const keptFrom = domain ? (fromTyped ?? "").trim().toLowerCase() : ""
  const fromIssue = domain ? fromProblem(keptFrom, domain, ownAddresses) : undefined
  const fromMissing = !!domain && !keptFrom && !channelFrom
  const fromOk = !fromIssue && !fromMissing
  const fromOptions = [...new Set([...ownAddresses, channelFrom].filter(Boolean))]
  const [to, setTo] = useState<string[]>(
    () => draft?.draft.recipients?.to ?? (draft?.conversation.contact.email ? [draft.conversation.contact.email] : [])
  )
  const [cc, setCc] = useState<string[]>(() => draft?.draft.recipients?.cc ?? [])
  const [bcc, setBcc] = useState<string[]>(() => draft?.draft.recipients?.bcc ?? [])
  const [ccOpen, setCcOpen] = useState(() => !!draft?.draft.recipients?.cc.length)
  const [bccOpen, setBccOpen] = useState(() => !!draft?.draft.recipients?.bcc.length)
  const [subject, setSubject] = useState(draft?.conversation.subject ?? "")
  const [body, setBody] = useState(draft?.draft.body ?? "")
  const [files, setFiles] = useState<File[]>([])
  const [noSignature, setNoSignature] = useState(false)
  const [design, setDesign] = useState<DesignPick | undefined>(() => (draft ? pickOf(draft.draft) : undefined))
  const [designOpen, setDesignOpen] = useState(false)
  const [conversationId, setConversationId] = useState<string | undefined>(draft?.conversation.id)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [state, setState] = useState<SaveState>(reopened ? "saved" : "idle")
  const [laterOpen, setLaterOpen] = useState(false)
  const toHints = useSuggestions()
  const ccHints = useSuggestions()
  const bccHints = useSuggestions()
  const fileInput = useRef<HTMLInputElement>(null)
  const toInput = useRef<HTMLInputElement>(null)
  const signature = useMySignatures().data?.find((s) => s.inbox_id === inboxId)?.html
  const kept = draft?.draft.attachments ?? []

  const saved = useRef<Saved | null>(
    draft
      ? {
          id: draft.draft.id,
          conversationId: draft.conversation.id,
          inboxId: draft.conversation.inbox_id,
          structure: JSON.stringify([draft.conversation.inbox_id, false, []]),
          fields: JSON.stringify([
            draft.draft.recipients?.to ?? [],
            draft.draft.recipients?.cc ?? [],
            draft.draft.recipients?.bcc ?? [],
            draft.conversation.subject.trim(),
            pickKey(pickOf(draft.draft)),
            draft.draft.draft_from_address ?? "",
          ]),
          body: draft.draft.body.trim(),
          from: draft.draft.draft_from_address ?? "",
        }
      : null
  )
  const chain = useRef<Promise<unknown>>(Promise.resolve())
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const hasContent =
    to.length + cc.length + bcc.length > 0 || subject.trim() !== "" || body.trim() !== "" || files.length > 0
  const ready = !!inboxId && to.length > 0 && subject.trim() !== ""
  const designRecipients = !!design && (to.length > 1 || cc.length > 0)
  const designBlocked = useDesignBlocked(conversationId, design)
  const saveable = ready && fromOk && !designRecipients && (body.trim() !== "" || files.length > 0 || kept.length > 0)
  const canSend = saveable && !busy && !designBlocked
  const structure = JSON.stringify([inboxId, noSignature, files.map((f) => `${f.name}:${f.size}:${f.lastModified}`)])
  const fields = JSON.stringify([to, cc, bcc, subject.trim(), pickKey(design), fromTyped ?? ""])
  const latest = useLatest({
    inboxId,
    channelId: senderChannel?.id,
    from: keptFrom,
    catchAll: !!domain,
    to,
    cc,
    bcc,
    subject,
    body,
    files,
    noSignature,
    structure,
    fields,
    saveable,
    design,
  })

  const run = useCallback(async () => {
    const cur = latest.current
    if (!cur.saveable || !cur.inboxId) return
    const text = cur.body.trim()
    const rec = saved.current
    if (rec && rec.structure === cur.structure) {
      if (rec.body === text && rec.fields === cur.fields) return
      await unwrap(
        api.PATCH("/v1/messages/{messageId}", {
          params: { path: { messageId: rec.id } },
          body: {
            body: text,
            to: cur.to,
            cc: cur.cc,
            bcc: cur.bcc,
            subject: cur.subject.trim(),
            ...(cur.catchAll && cur.from !== rec.from ? { from_address: cur.from || null } : {}),
            ...designPatch(cur.design),
          },
        })
      )
      saved.current = { ...rec, body: text, fields: cur.fields, from: cur.from }
      return
    }
    const made = await post({
      inboxId: cur.inboxId,
      to: cur.to,
      cc: cur.cc,
      bcc: cur.bcc,
      subject: cur.subject,
      body: cur.body,
      files: cur.files,
      signature: !cur.noSignature,
      clientId: newId(),
      channelId: cur.channelId,
      from: cur.from,
      design: cur.design,
    })
    saved.current = {
      id: made.message.id,
      conversationId: made.conversation.id,
      inboxId: cur.inboxId,
      structure: cur.structure,
      fields: cur.fields,
      body: text,
      from: cur.from,
    }
    setConversationId(made.conversation.id)
    if (rec) await api.DELETE("/v1/messages/{messageId}", { params: { path: { messageId: rec.id } } })
  }, [latest])
  const save = useCallback(() => {
    setState("saving")
    const next = chain.current
      .catch(() => undefined)
      .then(run)
      .then(
        () => setState(saved.current ? "saved" : "idle"),
        (e: unknown) => {
          setState("failed")
          throw e
        }
      )
    chain.current = next
    return next
  }, [run, setState])

  useEffect(() => toInput.current?.focus(), [])
  useEffect(() => {
    if (!saveable) return
    const rec = saved.current
    if (rec && rec.structure === structure && rec.fields === fields && rec.body === body.trim()) return
    timer.current = setTimeout(() => {
      timer.current = undefined
      void save().catch((e: unknown) => {
        if (latest.current.design && isDesignError(e)) setError(e)
      })
    }, AUTOSAVE_MS)
    return () => clearTimeout(timer.current)
  }, [saveable, structure, fields, body, save, latest])

  const go = async (at?: Date) => {
    if (!canSend) return
    setBusy(true)
    setError(null)
    try {
      clearTimeout(timer.current)
      timer.current = undefined
      await save()
      const rec = saved.current
      if (!rec) return
      const sent = await unwrap(
        api.POST("/v1/messages/{messageId}/send", {
          params: { path: { messageId: rec.id } },
          body: { from_address: domain ? keptFrom || undefined : sender?.address, send_at: at?.toISOString() },
        })
      )
      saved.current = null
      onClose()
      if (at) {
        const when = formatWhen(at, i18n.locale)
        toast(t`Scheduled for ${when}`, () =>
          unwrap(api.DELETE("/v1/messages/{messageId}/schedule", { params: { path: { messageId: sent.id } } })).then(
            () => toast(t`Schedule cancelled`),
            (e: unknown) => toast(errorText(e))
          )
        )
      } else toast(t`Mail sent`, () => navigate(`/inbox/${rec.conversationId}?view=sent`), t`View`)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  const changeFrom = (value: string) => {
    if (fromError(error)) setError(null)
    setFromTyped(value)
  }
  const discard = async () => {
    clearTimeout(timer.current)
    timer.current = undefined
    setBusy(true)
    try {
      await chain.current.catch(() => undefined)
      const rec = saved.current
      if (rec) await api.DELETE("/v1/messages/{messageId}", { params: { path: { messageId: rec.id } } })
      saved.current = null
      onClose()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  const close = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      clearTimeout(timer.current)
      timer.current = undefined
      if (saveable) await save()
      if (saved.current) {
        onClose()
        toast(t`Draft saved`)
      } else if (hasContent && !asking) setAsking(true)
      else onClose()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  const fromFailure = domain ? fromError(error) : undefined
  const flagged = failedAddress(error)
  const addFiles = (more: File[]) => setFiles((f) => [...f, ...more].slice(0, MAX_FILES))
  const sendKey = `${mod}↵`
  const sendKeys = sendKey
  const laterKey = `${alt}↵`
  const inboxName = options.find((i) => i.id === inboxId)?.name ?? ""

  const field = "flex flex-col gap-1.5"
  const fieldLabel = "text-small font-medium text-foreground"
  const boxed = "rounded-lg border border-input bg-background px-2 py-0.5 focus-within:border-ring"
  const saveState = state !== "idle" && (
    <span
      className={cn("text-small", state === "failed" ? "text-destructive" : "text-muted-foreground")}
      aria-live="polite"
      data-testid="compose-saved"
    >
      {state === "saving" ? (
        <Trans>Saving…</Trans>
      ) : state === "saved" ? (
        <Trans>Saved</Trans>
      ) : (
        <Trans>Not saved</Trans>
      )}
    </span>
  )
  return (
    <DetailLayout
      testId="mail"
      header={
        <PageHeader
          back={{ label: backLabel, onClick: () => void close(), testId: "compose-close" }}
          crumbs={[{ label: backLabel }, { label: reopened ? t`Draft` : t`New mail` }]}
          actions={saveState}
        />
      }
    >
      <section
        aria-label={reopened ? t`Draft` : t`New mail`}
        className="@container/composer flex w-full flex-col"
        data-testid="compose"
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.defaultPrevented) {
            e.stopPropagation()
            void close()
          } else if (e.altKey && e.code === "KeyD") {
            e.preventDefault()
            if (inboxId) setDesignOpen(true)
          } else if (e.key === "Enter" && e.altKey) {
            e.preventDefault()
            if (canSend) setLaterOpen(true)
          } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            void go()
          }
        }}
      >
        <div className="flex flex-col gap-3.5 rounded-xl border bg-card p-4 phone:p-3">
          <div className={field}>
            <span className={fieldLabel}>
              <Trans>From</Trans>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {reopened ? (
                <span className="min-w-40 flex-1 truncate pt-1.5 text-body" data-testid="compose-from">
                  {inboxName}
                </span>
              ) : (
                <NativeSelect
                  className="min-w-40 flex-1"
                  value={inboxId ?? ""}
                  aria-label={t`From`}
                  onChange={(e) => {
                    setPicked(e.target.value)
                    setDesign(undefined)
                  }}
                  data-testid="compose-from"
                >
                  {options.map((i) => (
                    <NativeSelectOption key={i.id} value={i.id}>
                      {i.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              )}
              {domain ? (
                <FromField
                  className="min-w-40 flex-1"
                  domain={domain}
                  value={fromTyped ?? channelFrom}
                  onChange={changeFrom}
                  placeholder={channelFrom || undefined}
                  suggestions={fromOptions}
                  problem={fromIssue}
                  missing={fromMissing}
                  error={fromFailure && !fromIssue ? errorText(fromFailure) : undefined}
                  testId="compose-from-field"
                />
              ) : (
                <FromPicker
                  className="min-w-40 flex-1"
                  channelAddress={sendingAddress(inboxChannels[0])}
                  senders={senders}
                  value={pickedFrom}
                  onChange={setPickedFrom}
                  testId="compose-send-as"
                />
              )}
            </div>
            <OnBehalfNote inboxId={inboxId} />
          </div>
          <div className={field}>
            <span className={fieldLabel}>
              <Trans>To</Trans>
            </span>
            <AddressChips
              ref={toInput}
              label={t`To`}
              value={to}
              onChange={setTo}
              max={MAX_RECIPIENTS}
              flagged={flagged ? [flagged] : []}
              below
              testId="compose-to"
              className={boxed}
              {...toHints}
            />
            <span className="text-caption text-muted-foreground">
              <Trans>Press Enter or a comma after each address.</Trans>
            </span>
            {!ccOpen && !bccOpen && (
              <button
                type="button"
                className={cn(toggleClass, "self-start")}
                onClick={() => {
                  setCcOpen(true)
                  setBccOpen(true)
                }}
                data-testid="compose-cc-toggle"
              >
                <Trans>Add Cc or Bcc</Trans>
              </button>
            )}
          </div>
          {(ccOpen || bccOpen) && (
            <div className="grid grid-cols-2 gap-3 phone:grid-cols-1">
              <div className={field}>
                <span className={fieldLabel}>
                  <Trans>Cc</Trans>
                </span>
                <AddressChips
                  label={t`Cc`}
                  value={cc}
                  onChange={setCc}
                  max={MAX_RECIPIENTS}
                  flagged={flagged ? [flagged] : []}
                  below
                  testId="compose-cc"
                  className={boxed}
                  {...ccHints}
                />
              </div>
              <div className={field}>
                <span className={fieldLabel}>
                  <Trans>Bcc</Trans>
                </span>
                <AddressChips
                  label={t`Bcc`}
                  value={bcc}
                  onChange={setBcc}
                  max={MAX_RECIPIENTS}
                  flagged={flagged ? [flagged] : []}
                  below
                  testId="compose-bcc"
                  className={boxed}
                  {...bccHints}
                />
              </div>
              <p className="col-span-full -mt-1.5 text-caption text-muted-foreground">
                <Trans>Bcc recipients get the mail but are hidden from everyone else.</Trans>
              </p>
            </div>
          )}
          <label className={field}>
            <span className={fieldLabel}>
              <Trans>Subject</Trans>
            </span>
            <Input
              value={subject}
              maxLength={500}
              onChange={(e) => setSubject(e.target.value)}
              data-testid="compose-subject"
            />
          </label>
          {design && <DesignBar pick={design} onChange={setDesign} conversationId={conversationId} body={body} />}
          {designRecipients && (
            <p role="alert" className="text-caption text-destructive" data-testid="compose-design-recipients">
              <Trans>
                A mail in a design goes to one person: remove the other recipients and the Cc, or send it without the
                design.
              </Trans>
            </p>
          )}
          <label className={field}>
            <span className={fieldLabel}>
              <Trans>Message</Trans>
            </span>
            <Textarea
              variant="reading"
              value={body}
              maxLength={65536}
              placeholder={t`Write your mail…`}
              onChange={(e) => setBody(e.target.value)}
              onPaste={(e) => {
                if (reopened) return
                const pasted = Array.from(e.clipboardData.files)
                if (pasted.length === 0) return
                e.preventDefault()
                addFiles(pasted)
              }}
              className="min-h-50"
              data-testid="compose-body"
            />
          </label>
          {signature && !reopened && !design && (
            <div className="flex items-start gap-3 border-t pt-2" data-testid="compose-signature">
              <div className={cn("min-w-0 flex-1 opacity-70", noSignature && "line-through opacity-40")}>
                <SignatureHtml html={signature} className="max-h-24 overflow-y-auto" />
              </div>
              <Button
                variant="faint"
                size="xs"
                className="shrink-0"
                aria-pressed={noSignature}
                onClick={() => setNoSignature((x) => !x)}
                data-testid="compose-signature-toggle"
              >
                {noSignature ? <Trans>Add it back</Trans> : <Trans>Leave it out</Trans>}
              </Button>
            </div>
          )}
          <div className={field}>
            <span className={fieldLabel}>
              <Trans>Attachments</Trans>
            </span>
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              data-testid="compose-files"
              onChange={(e) => {
                addFiles(Array.from(e.target.files ?? []))
                e.target.value = ""
              }}
            />
            <ul className="flex flex-wrap items-center gap-1.5">
              {kept.map((a) => (
                <li
                  key={a.id}
                  className="flex h-10 max-w-full items-center gap-2 rounded-lg border bg-background ps-2.5 pe-3 text-small"
                >
                  <PaperclipIcon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="max-w-48 truncate font-medium">{a.filename}</span>
                  <span className="text-caption text-muted-foreground">{formatBytes(a.size, i18n.locale)}</span>
                </li>
              ))}
              {files.map((f, i) => (
                <li
                  key={`${f.name}-${i}`}
                  className="flex h-10 max-w-full items-center gap-2 rounded-lg border bg-background ps-2.5 pe-1 text-small"
                >
                  <FileThumb file={f} />
                  <span className="max-w-48 truncate font-medium">{f.name}</span>
                  <span className="text-caption text-muted-foreground">{formatBytes(f.size, i18n.locale)}</span>
                  <Button
                    variant="faint"
                    size="icon-xs"
                    aria-label={t`Remove ${f.name}`}
                    onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}
                  >
                    <XIcon />
                  </Button>
                </li>
              ))}
              {!reopened && (
                <li>
                  <Button variant="outline" onClick={() => fileInput.current?.click()} data-testid="compose-attach">
                    <PaperclipIcon />
                    <Trans>Attach files</Trans>
                  </Button>
                </li>
              )}
              {inboxId && (
                <li>
                  <DesignButton
                    open={designOpen}
                    onOpenChange={setDesignOpen}
                    inboxId={inboxId}
                    conversationId={conversationId}
                    chosen={design}
                    onPick={setDesign}
                    shortcut={`${alt}D`}
                  />
                </li>
              )}
            </ul>
          </div>
          <ComposeError error={fromFailure ? null : error} />
          {asking ? (
            <div className="flex flex-wrap items-center gap-2" data-testid="compose-ask">
              <span className="flex-1 text-small phone:basis-full">
                <Trans>This mail needs a recipient, a subject and some text before it can be kept as a draft.</Trans>
              </span>
              <Button variant="ghost" size="sm" onClick={() => setAsking(false)}>
                <Trans>Keep writing</Trans>
              </Button>
              <Button variant="outline" size="sm" onClick={onClose} data-testid="compose-discard">
                <Trans>Discard</Trans>
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                disabled={!canSend}
                onClick={() => void go()}
                title={t`Send (${sendKeys})`}
                data-testid="compose-send"
              >
                <Trans>Send</Trans>
                <Kbd look="on-ink">{sendKey}</Kbd>
              </Button>
              <SendLaterMenu
                open={laterOpen}
                onOpenChange={setLaterOpen}
                align="start"
                trigger={
                  <Button
                    variant="outline"
                    disabled={!canSend}
                    title={t`Send later (${laterKey})`}
                    data-testid="compose-send-later"
                  />
                }
                onPick={(at) => void go(at)}
              >
                <ClockIcon />
                <Trans>Send later</Trans>
              </SendLaterMenu>
              <Button variant="outline" disabled={busy} onClick={() => void close()} data-testid="compose-save">
                <Trans>Save draft</Trans>
              </Button>
              <Button
                variant="ghost"
                disabled={busy || !hasContent}
                onClick={() => void discard()}
                data-testid="compose-discard"
              >
                <Trans>Discard</Trans>
              </Button>
            </div>
          )}
        </div>
      </section>
    </DetailLayout>
  )
}
