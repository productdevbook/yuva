import { Trans } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { CheckIcon, LockIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { PasskeyButton } from "@/features/auth/EmailStep"
import { noteMethod } from "@/features/auth/lastMethod"
import { api, ApiError, unwrap, type Me } from "@/lib/api"

const LENGTH = 6

export function CodeStep({
  email,
  resent,
  error,
  onSignedIn,
}: {
  email: string
  resent: boolean
  error: unknown
  onSignedIn: (me: Me) => void
}) {
  const [code, setCode] = useState("")
  const verify = useMutation({
    mutationFn: (value: string) => unwrap(api.POST("/v1/auth/code/verify", { body: { email, code: value } })),
    onSuccess: (me) => {
      noteMethod("code")
      onSignedIn(me)
    },
  })
  const paused = verify.error instanceof ApiError && verify.error.code === "sign_in_paused"
  if (paused)
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="destructive" className="bg-late/5">
          <LockIcon />
          <AlertDescription>
            <Trans>
              Too many wrong codes were entered for this address today. Try again later, or sign in with a passkey.
            </Trans>
          </AlertDescription>
        </Alert>
        <PasskeyButton onSignedIn={onSignedIn} />
      </div>
    )
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        verify.mutate(code)
      }}
    >
      <FieldGroup>
        <Field data-invalid={verify.isError || undefined}>
          <FieldLabel htmlFor="code">
            <Trans>Code</Trans>
          </FieldLabel>
          <Input
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={LENGTH}
            placeholder="••••••"
            aria-invalid={verify.isError || undefined}
            className="h-12 text-center text-xl tracking-[.5em] md:text-xl"
            value={code}
            onChange={(e) => {
              const value = e.target.value.replace(/\D/g, "").slice(0, LENGTH)
              setCode(value)
              if (value.length === LENGTH && !verify.isPending) verify.mutate(value)
            }}
          />
          {verify.error ? (
            <FieldError>
              <Trans>The code is wrong or has expired.</Trans>
            </FieldError>
          ) : resent ? (
            <p
              role="status"
              className="flex items-start gap-2 rounded-md border border-good/30 bg-good/5 p-2.5 text-sm text-good"
            >
              <CheckIcon className="mt-0.5 size-4 shrink-0" />
              <Trans>We sent a new code. Only the newest code works.</Trans>
            </p>
          ) : (
            <FieldDescription>
              <Trans>Not there after a minute? Look in your spam or junk folder, or send a new code below.</Trans>
            </FieldDescription>
          )}
        </Field>
        <ErrorAlert error={error} />
        <Button type="submit" size="lg" disabled={verify.isPending || code.length !== LENGTH}>
          <Trans>Sign in</Trans>
        </Button>
      </FieldGroup>
    </form>
  )
}
