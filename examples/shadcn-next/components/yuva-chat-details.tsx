"use client"

import * as React from "react"
import { ApiError } from "useyuva"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { YuvaChatState } from "@/hooks/use-yuva-chat"
import { cn } from "@/lib/utils"
import { defaultYuvaChatLabels, isEmail, type YuvaChatLabels } from "@/lib/yuva-chat-utils"

type Field = "name" | "email"

export function useYuvaChatDetails(
  chat: Pick<YuvaChatState, "asking" | "saveDetails" | "activeId" | "draft" | "setDraft">
) {
  const { asking, saveDetails, activeId, setDraft } = chat
  const { name, email } = chat.draft
  const nameField = React.useRef<HTMLInputElement>(null)
  const emailField = React.useRef<HTMLInputElement>(null)
  const [invalid, setInvalid] = React.useState({ name: false, email: false })
  const [failure, setFailure] = React.useState<"failed" | "limited" | null>(null)
  const [busy, setBusy] = React.useState(false)

  const validEmail = isEmail(email.trim())
  const missing =
    !!asking && ((asking.name === "required" && !name.trim()) || (asking.email === "required" && !validEmail))

  const change = (field: Field, value: string) => {
    setDraft(field === "name" ? { name: value } : { email: value })
    setInvalid((current) => ({ ...current, [field]: false }))
    setFailure(null)
  }

  const refuse = (next: { name: boolean; email: boolean }) => {
    setInvalid(next)
    const field = next.name ? nameField : next.email ? emailField : null
    field?.current?.focus({ preventScroll: true })
    return field !== null
  }

  const save = async (): Promise<boolean> => {
    if (busy) return false
    if (!asking) return true
    const details = {
      name: (asking.name && name.trim()) || undefined,
      email: (asking.email && email.trim()) || undefined,
    }
    const nothing = !details.name && !details.email
    const saveNothing = nothing && !asking.before
    setFailure(null)
    const refused = refuse({
      name: !details.name && (asking.name === "required" || (saveNothing && !!asking.name)),
      email: details.email ? !validEmail : asking.email === "required" || (saveNothing && !asking.name),
    })
    if (refused) return false
    if (nothing) return true
    setBusy(true)
    try {
      await saveDetails(details)
      setDraft({ name: "", email: "" }, activeId)
      return true
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0
      if (status === 400 && details.email) refuse({ name: false, email: true })
      else setFailure(status === 429 ? "limited" : "failed")
      return false
    } finally {
      setBusy(false)
    }
  }

  return {
    nameField,
    emailField,
    name,
    email,
    invalid,
    failure,
    busy,
    held: busy || (!!asking && (asking.before ? missing : asking.required)),
    change,
    leaveEmail: () => {
      if (asking?.before && email.trim() && !validEmail) setInvalid((current) => ({ ...current, email: true }))
    },
    save,
  }
}

export interface YuvaChatDetailsProps {
  chat: Pick<YuvaChatState, "asking" | "skipDetails">
  details: ReturnType<typeof useYuvaChatDetails>
  onSubmit: () => void
  onSkip?: () => void
  labels?: Partial<YuvaChatLabels>
  className?: string
}

export function YuvaChatDetails({ chat, details, onSubmit, onSkip, labels: custom, className }: YuvaChatDetailsProps) {
  const labels = React.useMemo(() => ({ ...defaultYuvaChatLabels, ...custom }), [custom])
  const id = React.useId()
  const { asking } = chat
  const { nameField, emailField, name, email, invalid, failure, busy, change } = details
  if (!asking) return null
  return (
    <form
      noValidate
      aria-busy={busy}
      className={cn("flex flex-col gap-3 rounded-xl border border-input p-3", className)}
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      {asking.name && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>
            {asking.name === "required" ? labels.detailsName : labels.detailsNameOptional}
          </Label>
          <Input
            ref={nameField}
            id={`${id}-name`}
            dir="auto"
            autoComplete="name"
            maxLength={200}
            required={asking.name === "required"}
            readOnly={busy}
            value={name}
            aria-invalid={invalid.name}
            aria-describedby={invalid.name ? `${id}-name-error` : undefined}
            onChange={(event) => change("name", event.target.value)}
          />
          {invalid.name && (
            <p id={`${id}-name-error`} role="alert" className="text-xs text-destructive">
              {labels.detailsNameInvalid}
            </p>
          )}
        </div>
      )}
      {asking.email && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-email`}>
            {asking.email === "required" ? labels.detailsEmail : labels.detailsEmailOptional}
          </Label>
          <Input
            ref={emailField}
            id={`${id}-email`}
            type="email"
            autoComplete="email"
            required={asking.email === "required"}
            readOnly={busy}
            value={email}
            aria-invalid={invalid.email}
            aria-describedby={invalid.email ? `${id}-email-error` : undefined}
            onChange={(event) => change("email", event.target.value)}
            onBlur={details.leaveEmail}
          />
          {invalid.email && (
            <p id={`${id}-email-error`} role="alert" className="text-xs text-destructive">
              {labels.detailsEmailInvalid}
            </p>
          )}
        </div>
      )}
      {failure && (
        <p role="alert" className="text-xs text-destructive">
          {failure === "limited" ? labels.detailsLimited : labels.detailsFailed}
        </p>
      )}
      {!asking.before && (
        <div className="flex justify-end gap-2">
          {!asking.required && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                chat.skipDetails()
                onSkip?.()
              }}
            >
              {labels.detailsSkip}
            </Button>
          )}
          <Button type="submit" size="sm" disabled={busy}>
            {labels.detailsSave}
          </Button>
        </div>
      )}
    </form>
  )
}
