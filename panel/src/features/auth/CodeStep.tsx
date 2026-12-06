import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup } from "@/components/ui/field"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { api, unwrap, type Me } from "@/lib/api"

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
    onSuccess: onSignedIn,
  })
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        verify.mutate(code)
      }}
    >
      <FieldGroup>
        <Field data-invalid={verify.isError || undefined}>
          <InputOTP
            maxLength={SLOTS.length}
            inputMode="numeric"
            autoFocus
            aria-label={t`Code`}
            value={code}
            onChange={(value) => {
              setCode(value)
              if (value.length === SLOTS.length && !verify.isPending) verify.mutate(value)
            }}
          >
            <InputOTPGroup>
              {SLOTS.map((i) => (
                <InputOTPSlot key={i} index={i} aria-invalid={verify.isError || undefined} />
              ))}
            </InputOTPGroup>
          </InputOTP>
          {verify.error ? (
            <FieldError>
              <Trans>The code is wrong or has expired.</Trans>
            </FieldError>
          ) : (
            <FieldDescription>
              {resent ? (
                <Trans>We sent a new code. Only the newest code works.</Trans>
              ) : (
                <Trans>Not there after a minute? Look in your spam or junk folder, or send a new code below.</Trans>
              )}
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
