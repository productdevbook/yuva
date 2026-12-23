import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { CheckIcon, FingerprintIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { lastMethod, noteMethod } from "@/features/auth/lastMethod"
import type { Me } from "@/lib/api"
import { signInWithPasskey } from "@/lib/passkey"

export function PasskeyButton({ onSignedIn }: { onSignedIn: (me: Me) => void }) {
  const { t } = useLingui()
  const passkey = useMutation({
    mutationFn: signInWithPasskey,
    onSuccess: (me) => {
      noteMethod("passkey")
      onSignedIn(me)
    },
  })
  return (
    <>
      <ErrorAlert
        error={passkey.error && t`The passkey sign-in did not complete. Try again or use an e-mailed code.`}
      />
      <Button type="button" variant="outline" size="lg" onClick={() => passkey.mutate()} disabled={passkey.isPending}>
        <FingerprintIcon data-icon="inline-start" />
        <Trans>Sign in with a passkey</Trans>
      </Button>
    </>
  )
}

export function EmailStep({
  email,
  onEmail,
  busy,
  error,
  onRetry,
  onSubmit,
  onSignedIn,
  note,
}: {
  note?: React.ReactNode
  email: string
  onEmail: (email: string) => void
  busy: boolean
  error: unknown
  onRetry?: () => void
  onSubmit: () => void
  onSignedIn: (me: Me) => void
}) {
  const { t } = useLingui()
  const [usedPasskey] = useState(() => lastMethod() === "passkey")
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      <FieldGroup>
        <ErrorAlert error={error} onRetry={onRetry} />
        <Field>
          <FieldLabel htmlFor="email">
            <Trans>E-mail address</Trans>
          </FieldLabel>
          <Input
            id="email"
            type="email"
            autoComplete="username webauthn"
            required
            autoFocus
            value={email}
            onChange={(e) => onEmail(e.target.value)}
            placeholder={t`you@company.com`}
          />
        </Field>
        <Button type="submit" size="lg" disabled={busy}>
          <Trans>Send me a code</Trans>
        </Button>
        <FieldSeparator className="[&>[data-slot=field-separator-content]]:bg-card">
          <Trans>or</Trans>
        </FieldSeparator>
        <div className="flex flex-col gap-2">
          <PasskeyButton onSignedIn={onSignedIn} />
          {usedPasskey && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <CheckIcon className="size-3.5 shrink-0 text-good" />
              <Trans>Last time you signed in on this browser with a passkey.</Trans>
            </p>
          )}
        </div>
        {note && <p className="text-[13px] text-ink-quiet">{note}</p>}
      </FieldGroup>
    </form>
  )
}
