import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { CheckIcon, KeyRoundIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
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
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="y-lg w-full"
        onClick={() => passkey.mutate()}
        disabled={passkey.isPending}
      >
        <KeyRoundIcon data-icon="inline-start" />
        <Trans>Sign in with a passkey</Trans>
      </Button>
      {!!passkey.error && (
        <div className="y-mt8">
          <ErrorAlert error={t`The passkey sign-in did not complete. Try again or use an e-mailed code.`} />
        </div>
      )}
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
      <ErrorAlert error={error} onRetry={onRetry} />
      <label className="y-fl">
        <span>
          <Trans>E-mail address</Trans>
        </span>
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
      </label>
      <Button type="submit" size="lg" className="y-lg y-mt16 w-full" disabled={busy}>
        <Trans>Send me a code</Trans>
      </Button>
      <div className="y-orl">
        <Trans>or</Trans>
      </div>
      <PasskeyButton onSignedIn={onSignedIn} />
      {usedPasskey && (
        <p className="y-row y-s12 y-q y-mt8 gap-1.5">
          <CheckIcon className="size-3.5 shrink-0 text-good" />
          <Trans>Last time you signed in on this browser with a passkey.</Trans>
        </p>
      )}
      {note && <p className="y-s13 y-q y-mt16">{note}</p>}
    </form>
  )
}
