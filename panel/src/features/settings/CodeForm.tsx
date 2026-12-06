import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

export function CodeForm({
  submit,
  busy,
  error,
  onCode,
  onResend,
}: {
  submit: React.ReactNode
  busy: boolean
  error?: unknown
  onCode: (code: string) => void
  onResend: () => void
}) {
  const { t } = useLingui()
  const [code, setCode] = useState("")
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        onCode(code)
      }}
    >
      <div className="flex flex-wrap gap-2">
        <Input
          value={code}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          aria-label={t`Code`}
          placeholder="123456"
          className="w-32 tabular-nums"
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
        />
        <Button type="submit" disabled={busy || code.length !== 6}>
          {submit}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onResend}>
          <Trans>Send a new code</Trans>
        </Button>
      </div>
      <ErrorAlert error={error} />
    </form>
  )
}
