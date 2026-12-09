import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { CheckIcon, LockIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { PasskeyButton } from "@/features/auth/EmailStep"
import { noteMethod } from "@/features/auth/lastMethod"
import { api, ApiError, unwrap, type Me } from "@/lib/api"

const SLOTS = [0, 1, 2, 3, 4, 5]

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
  const { t } = useLingui()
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
          <InputOTP
            id="code"
            maxLength={SLOTS.length}
            containerClassName="w-full"
            inputMode="numeric"
            autoFocus
            aria-label={t`Code`}
            value={code}
            onChange={(value) => {
              setCode(value)
              if (value.length === SLOTS.length && !verify.isPending) verify.mutate(value)
            }}
          >
            <InputOTPGroup className="w-full gap-2 has-aria-invalid:ring-0">
              {SLOTS.map((i) => (
                <InputOTPSlot
                  key={i}
                  index={i}
                  className="h-12! min-w-0 flex-1 rounded-md! border text-lg"
                  aria-invalid={verify.isError || undefined}
                />
              ))}
            </InputOTPGroup>
          </InputOTP>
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
        <Button type="submit" disabled={verify.isPending || code.length !== SLOTS.length}>
          <Trans>Sign in</Trans>
        </Button>
      </FieldGroup>
    </form>
  )
}
