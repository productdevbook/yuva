import { Trans } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { api, ApiError, unwrap } from "@/lib/api"

export function Unlock({
  token,
  again,
  onUnlocked,
}: {
  token: string
  again: boolean
  onUnlocked: (access: string) => void
}) {
  const [password, setPassword] = useState("")
  const unlock = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/client/v1/analytics-shares/{token}/access", { params: { path: { token } }, body: { password } })
      ),
    onSuccess: (r) => onUnlocked(r.access_token),
  })
  const error = unlock.error instanceof ApiError ? unlock.error : null
  const wrong = error?.code === "wrong_password"
  const busy = error?.status === 429
  return (
    <form
      className="mx-auto flex w-full max-w-sm flex-col gap-5 py-16"
      onSubmit={(e) => {
        e.preventDefault()
        unlock.mutate()
      }}
    >
      <h1 className="text-2xl font-semibold tracking-tight">
        <Trans>This report has a password</Trans>
      </h1>
      <Field data-invalid={wrong || undefined}>
        <FieldLabel htmlFor="share-password">
          <Trans>Password</Trans>
        </FieldLabel>
        <Input
          id="share-password"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={password}
          aria-invalid={wrong || undefined}
          onChange={(e) => setPassword(e.target.value)}
        />
        {wrong ? (
          <FieldError>
            <Trans>That password is not right.</Trans>
          </FieldError>
        ) : busy ? (
          <FieldError>
            <Trans>Too many tries. Wait a minute and try again.</Trans>
          </FieldError>
        ) : (
          <FieldDescription>
            {again ? (
              <Trans>Your access ended. Enter the password again to keep reading.</Trans>
            ) : (
              <Trans>Enter the password you were given with the link.</Trans>
            )}
          </FieldDescription>
        )}
      </Field>
      {!wrong && !busy && <ErrorAlert error={unlock.error} />}
      <Button type="submit" disabled={!password || unlock.isPending}>
        <Trans>Open report</Trans>
      </Button>
    </form>
  )
}
