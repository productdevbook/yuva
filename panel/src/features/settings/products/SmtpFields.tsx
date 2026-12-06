import { Trans, useLingui } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"
import { FieldRow, PickField, TextField } from "@/features/settings/inputs"
import { TLS } from "@/features/settings/products/emailForm"
import type { SmtpTls } from "@/lib/api"

export type Smtp = {
  host: string
  port: string
  tls: SmtpTls
  username: string
  password: string | null
  passwordSet: boolean
  clearing: boolean
}

type SmtpField = "host" | "port" | "tls" | "username" | "password"

type Props = {
  id: string
  smtp: Smtp
  set: (p: Partial<Smtp>) => void
  error: (field: SmtpField) => React.ReactNode
}

function Password({ id, smtp, set, error }: Props) {
  const { t } = useLingui()
  const label = <Trans>Password</Trans>
  if (smtp.password === null)
    return (
      <FieldRow id={`${id}-replace`} label={label} error={error("password")}>
        <div className="flex items-center gap-2 text-sm">
          <Trans>Password set</Trans>
          <Button id={`${id}-replace`} type="button" variant="outline" size="sm" onClick={() => set({ password: "" })}>
            <Trans>Replace</Trans>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => set({ password: "", passwordSet: false, clearing: true })}
          >
            <Trans>Remove</Trans>
          </Button>
        </div>
      </FieldRow>
    )
  return (
    <>
      <TextField
        id={`${id}-password`}
        type="password"
        label={label}
        hint={
          smtp.clearing && smtp.password === "" ? (
            <Trans>Saving removes the stored password.</Trans>
          ) : (
            <Trans>The password is stored encrypted and never shown again.</Trans>
          )
        }
        error={error("password")}
        maxLength={1024}
        autoComplete="new-password"
        placeholder={smtp.passwordSet ? t`New password` : undefined}
        value={smtp.password}
        onChange={(password) => set({ password })}
      />
      {(smtp.passwordSet || smtp.clearing) && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-auto! self-start"
          onClick={() => set({ password: null, passwordSet: true, clearing: false })}
        >
          <Trans>Keep</Trans>
        </Button>
      )}
    </>
  )
}

export function SmtpLogin(p: Props) {
  return (
    <>
      <TextField
        id={`${p.id}-username`}
        label={<Trans>Username</Trans>}
        error={p.error("username")}
        maxLength={320}
        autoComplete="off"
        value={p.smtp.username}
        onChange={(username) => p.set({ username })}
      />
      <Password {...p} />
    </>
  )
}

export function SmtpFields(p: Props & { required?: boolean }) {
  const { t } = useLingui()
  const { id, smtp, set, error, required } = p
  const tls: Record<SmtpTls, string> = {
    starttls: t`STARTTLS (port 587)`,
    tls: t`TLS (port 465)`,
    none: t`None (local relays and test servers only)`,
  }
  return (
    <>
      <div className="grid grid-cols-[1fr_7rem] gap-4">
        <TextField
          id={`${id}-host`}
          label={<Trans>SMTP host</Trans>}
          error={error("host")}
          required={required}
          maxLength={253}
          autoComplete="off"
          placeholder="smtp.example.com"
          value={smtp.host}
          onChange={(host) => set({ host })}
        />
        <TextField
          id={`${id}-port`}
          type="number"
          min={1}
          max={65535}
          label={<Trans>Port</Trans>}
          error={error("port")}
          placeholder={smtp.tls === "tls" ? "465" : "587"}
          value={smtp.port}
          onChange={(port) => set({ port })}
        />
      </div>
      <PickField
        id={`${id}-tls`}
        label={<Trans>Encryption</Trans>}
        error={error("tls")}
        value={smtp.tls}
        options={TLS.map((x) => [x, tls[x]] as const)}
        onChange={(next) => set({ tls: next })}
      />
      <SmtpLogin {...p} />
    </>
  )
}
