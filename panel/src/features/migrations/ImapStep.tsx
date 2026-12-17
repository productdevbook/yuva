import { Trans } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
import { useRoute, useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { useNumber } from "@/features/broadcasts/numbers"
import { Guide, Ready, TestButton, TestFailure, TestSteps } from "@/features/migrations/ConnectParts"
import { Frame } from "@/features/migrations/Frame"
import { useGuides } from "@/features/migrations/guides"
import { FollowsNotice } from "@/features/migrations/parts"
import { Note } from "@/features/settings/Note"
import {
  useMigrationStep,
  usePresets,
  useReplaceDraft,
  useSetCredentials,
  useTestConnection,
} from "@/features/migrations/queries"
import type { ConnectState } from "@/features/migrations/SourceStep"
import { isConnected } from "@/features/migrations/steps"
import { PickField, SwitchField, TextField } from "@/features/settings/inputs"
import type {
  Migration,
  MigrationCredentialsInput,
  MigrationPreset,
  MigrationTestResult,
  MigrationTls,
} from "@/lib/api"

function fingerprint(hex: string) {
  return hex.match(/.{2}/g)?.join(":").toUpperCase() ?? hex
}

function TakeoutOffer({ m }: { m: Migration }) {
  const { navigate } = useRouter()
  const takeout = usePresets().data?.find((p) => p.id === "takeout")
  const replace = useReplaceDraft()
  if (!takeout?.available) return null
  const start = () =>
    replace.mutate(
      {
        draft: m,
        body: {
          source: "file",
          preset: "takeout",
          source_address: m.source_address,
          ...(m.inbox_id ? { inbox_id: m.inbox_id } : {}),
          ...(m.channel_id ? { channel_id: m.channel_id } : {}),
        },
      },
      { onSuccess: (next) => void navigate(`/migrations/${next.id}/connect`) }
    )
  return (
    <Note title={<Trans>Very large mailbox? Start with a Google Takeout file</Trans>}>
      <Trans>
        Gmail lets other apps read about 1.5 GB a day over IMAP, so a mailbox of many gigabytes takes days. Google
        Takeout exports it as one file that uploads as fast as your connection allows. Import that first, then come back
        here with an app password for the newer mail and the switch.
      </Trans>
      <ErrorAlert error={replace.error} />
      <Button variant="outline" disabled={replace.isPending} onClick={start}>
        <Trans>Upload a Takeout file instead</Trans>
      </Button>
    </Note>
  )
}

export default function ImapStep({ m, preset }: { m: Migration; preset: MigrationPreset }) {
  const num = useNumber()
  const detected = ((useRoute().state ?? {}) as ConnectState).server
  const guide = useGuides()[m.preset]
  const provider = preset.name
  const address = m.source_address
  const custom = preset.servers.length === 0
  const several = preset.servers.length > 1
  const stored = m.credentials?.server
  const start = stored ?? detected ?? preset.servers[0] ?? { host: "", port: 993, tls: "tls" as MigrationTls }
  const [username, setUsername] = useState(preset.username === "local_part" ? address.split("@")[0]! : address)
  const [password, setPassword] = useState("")
  const [host, setHost] = useState(start.host)
  const [port, setPort] = useState(String(start.port))
  const [tls, setTls] = useState<MigrationTls>(start.tls)
  const [trust, setTrust] = useState(false)
  const [result, setResult] = useState<MigrationTestResult | null>(null)
  const credentials = useSetCredentials(m.id)
  const test = useTestConnection(m.id)
  const resume = useMigrationStep(m.id, "resume")
  const [reconnecting] = useState(m.state === "needs_attention")
  const pinned = result?.certificate_sha256
  const ok = result?.ok === true
  const ready = username.trim() !== "" && password !== "" && (!custom || (host.trim() !== "" && Number(port) > 0))
  const storedHost = stored?.host ?? ""
  const folders = num(result?.folders ?? 0)
  const messages = num(result?.messages ?? 0)

  const run = useMutation({
    mutationFn: async () => {
      setResult(null)
      const body: MigrationCredentialsInput = { username: username.trim(), password }
      if (custom || several) body.host = host.trim()
      if (custom) {
        body.port = Number(port) || 993
        body.tls = tls
      }
      if (trust && pinned) body.certificate_sha256 = pinned
      else if (m.credentials?.certificate_sha256 && host.trim() === stored?.host)
        body.certificate_sha256 = m.credentials.certificate_sha256
      await credentials.mutateAsync(body)
      const r = await test.mutateAsync()
      setResult(r)
      if (r.ok && reconnecting && r.migration.actions.includes("resume")) await resume.mutateAsync()
      return r
    },
  })

  return (
    <Frame
      step="connect"
      m={m}
      title={reconnecting ? <Trans>Reconnect {address}</Trans> : <Trans>Connect {address}</Trans>}
      text={
        reconnecting ? (
          <Trans>
            {provider} stopped accepting Yuva's sign-in. Enter a new app password; the migration continues where it
            stopped.
          </Trans>
        ) : preset.app_password ? (
          <Trans>{provider} lets other apps in with an app password, a separate password just for Yuva.</Trans>
        ) : (
          <Trans>Sign in with the mailbox's user name and password.</Trans>
        )
      }
    >
      {!reconnecting && <FollowsNotice m={m} />}
      {m.state === "draft" && !m.follows_migration_id && ["gmail", "google_workspace"].includes(m.preset) && (
        <TakeoutOffer m={m} />
      )}
      {reconnecting && !ok && m.state_reason && <Note danger>{m.state_reason}</Note>}
      {ok ? (
        <Ready
          m={m}
          resumed={reconnecting}
          title={
            <Trans>
              Connected to {address} · {folders} folders · {messages} messages
            </Trans>
          }
        />
      ) : (
        isConnected(m) && (
          <Ready m={m} title={<Trans>Connected to {storedHost}. Enter the password again only to change it.</Trans>} />
        )
      )}
      <Guide
        title={preset.app_password ? <Trans>Use an app password</Trans> : <Trans>Before you connect</Trans>}
        {...guide}
        preset={preset}
      />
      {m.actions.includes("set_credentials") && !ok && (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (ready) run.mutate()
          }}
        >
          <FieldGroup>
            <TextField
              id="migration-username"
              label={<Trans>User name</Trans>}
              autoComplete="off"
              value={username}
              onChange={setUsername}
            />
            <TextField
              id="migration-password"
              label={preset.app_password ? <Trans>App password</Trans> : <Trans>Password</Trans>}
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={setPassword}
            />
            {several && (
              <PickField
                id="migration-host"
                label={<Trans>Server</Trans>}
                value={host}
                options={preset.servers.map((s) => [s.host, s.host] as const)}
                onChange={setHost}
              />
            )}
            {custom && (
              <>
                <TextField
                  id="migration-host"
                  label={<Trans>IMAP server</Trans>}
                  placeholder="imap.example.com"
                  value={host}
                  onChange={setHost}
                />
                <TextField
                  id="migration-port"
                  label={<Trans>Port</Trans>}
                  inputMode="numeric"
                  value={port}
                  onChange={(v) => setPort(v.replace(/\D/g, ""))}
                />
                <PickField
                  id="migration-tls"
                  label={<Trans>Encryption</Trans>}
                  value={tls}
                  options={[
                    ["tls", "TLS"],
                    ["starttls", "STARTTLS"],
                  ]}
                  onChange={(v) => {
                    setTls(v)
                    if (v === "tls" && port === "143") setPort("993")
                    if (v === "starttls" && port === "993") setPort("143")
                  }}
                />
              </>
            )}
            {pinned && (
              <>
                <div className="flex flex-col gap-1 text-sm">
                  <span className="text-muted-foreground">
                    <Trans>SHA-256 fingerprint of the certificate the server sent</Trans>
                  </span>
                  <code className="font-mono text-xs break-all">{fingerprint(pinned)}</code>
                </div>
                <SwitchField
                  id="migration-trust"
                  label={
                    <Trans>
                      Trust this certificate for this server. Do this only if it is your own server and the fingerprint
                      matches.
                    </Trans>
                  }
                  checked={trust}
                  onChange={setTrust}
                />
              </>
            )}
          </FieldGroup>
          <p className="text-sm text-muted-foreground">
            <Trans>
              Yuva only reads. It never deletes, moves, archives or marks anything as read in {provider}, and your mail
              stays where it is.
            </Trans>{" "}
            {preset.app_password && (
              <Trans>
                An app password could be used to change mail; Yuva's connection refuses every command that changes
                anything. Yuva deletes this password when the migration ends; you can also revoke it in {provider}{" "}
                afterwards.
              </Trans>
            )}
          </p>
          <TestSteps pending={run.isPending} result={result} />
          <TestFailure result={result} provider={provider} host={host || start.host} />
          <ErrorAlert error={run.error} />
          <TestButton again={!!result} busy={run.isPending} ready={ready} />
        </form>
      )}
    </Frame>
  )
}
