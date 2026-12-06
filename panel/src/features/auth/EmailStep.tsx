import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { KeyRoundIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import type { Me } from "@/lib/api"
import { signInWithPasskey } from "@/lib/passkey"

export function EmailStep({
  email,
  onEmail,
  busy,
  error,
  onSubmit,
  onSignedIn,
}: {
  email: string
  onEmail: (email: string) => void
  busy: boolean
  error: unknown
  onSubmit: () => void
  onSignedIn: (me: Me) => void
}) {
  const { t } = useLingui()
  const passkey = useMutation({ mutationFn: signInWithPasskey, onSuccess: onSignedIn })
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      <FieldGroup>
        <ErrorAlert
          error={passkey.error ? t`The passkey sign-in did not complete. Try again or use an e-mailed code.` : error}
        />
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
        <Button type="submit" disabled={busy}>
          <Trans>Send me a code</Trans>
        </Button>
        <FieldSeparator className="[&>[data-slot=field-separator-content]]:bg-card">
          <Trans>or</Trans>
        </FieldSeparator>
        <Button type="button" variant="outline" onClick={() => passkey.mutate()} disabled={passkey.isPending}>
          <KeyRoundIcon data-icon="inline-start" />
          <Trans>Sign in with a passkey</Trans>
        </Button>
      </FieldGroup>
    </form>
  )
}
