import { Plural, Trans } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { FieldGroup } from "@/components/ui/field"
import { Guide, Ready, TestButton, TestFailure } from "@/features/migrations/ConnectParts"
import { Frame } from "@/features/migrations/Frame"
import { useGuides } from "@/features/migrations/guides"
import { FollowsNotice } from "@/features/migrations/parts"
import { Note } from "@/features/settings/Note"
import {
  useMigrationFolders,
  useMigrationStep,
  useSetCredentials,
  useTestConnection,
} from "@/features/migrations/queries"
import { isConnected } from "@/features/migrations/steps"
import { PickField, TextField } from "@/features/settings/inputs"
import type { Migration, MigrationCredentialsInput, MigrationPreset, MigrationTestResult } from "@/lib/api"

const SUBDOMAIN = /^[a-z0-9][a-z0-9-]{0,62}$/
const WEBSITE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

type Region = NonNullable<MigrationCredentialsInput["region"]>

const REGIONS: [Region, string][] = [
  ["us", "US · api.intercom.io"],
  ["eu", "EU · api.eu.intercom.io"],
  ["au", "AU · api.au.intercom.io"],
]

const EMPTY = { token: "", secret: "", subdomain: "", base_url: "", account: "", website_id: "" }

export default function TokenStep({ m, preset }: { m: Migration; preset: MigrationPreset }) {
  const guide = useGuides()[m.preset]
  const provider = preset.name
  const fields = preset.token_fields ?? ["token"]
  const [form, setForm] = useState(EMPTY)
  const [region, setRegion] = useState<Region>("us")
  const [result, setResult] = useState<MigrationTestResult | null>(null)
  const credentials = useSetCredentials(m.id)
  const test = useTestConnection(m.id)
  const resume = useMigrationStep(m.id, "resume")
  const reconnecting = m.state === "needs_attention"
  const connected = isConnected(m)
  const folders = useMigrationFolders(m.id, connected)
  const count = folders.data?.length ?? 0
  const value = {
    token: form.token.trim(),
    secret: form.secret.trim(),
    subdomain: form.subdomain.trim().toLowerCase(),
    base_url: form.base_url.trim(),
    account: form.account.trim(),
    website_id: form.website_id.trim().toLowerCase(),
  }
  const good = {
    token: value.token !== "",
    secret: value.secret !== "",
    subdomain: SUBDOMAIN.test(value.subdomain),
    base_url: value.base_url.startsWith("https://"),
    account: /^[0-9]{1,18}$/.test(value.account),
    website_id: WEBSITE_ID.test(value.website_id),
  }
  type Key = keyof typeof EMPTY
  const has = (k: Key | "region") => (fields as string[]).includes(k)
  const used = (Object.keys(EMPTY) as Key[]).filter((k) => k === "token" || has(k))
  const ready = used.every((k) => good[k])

  const run = useMutation({
    mutationFn: async () => {
      setResult(null)
      const body: MigrationCredentialsInput = {
        kind: "token",
        ...Object.fromEntries(used.map((k) => [k, value[k]])),
        ...(has("region") ? { region } : {}),
      }
      await credentials.mutateAsync(body)
      const r = await test.mutateAsync()
      setResult(r)
      if (r.ok && reconnecting && r.migration.actions.includes("resume")) await resume.mutateAsync()
      return r
    },
  })

  const field = (key: Key) => ({
    id: `migration-${key}`,
    value: form[key],
    onChange: (v: string) => setForm({ ...form, [key]: v }),
    "aria-invalid": (form[key] !== "" && !good[key]) || undefined,
    autoComplete: "off",
    spellCheck: false,
  })
  const hidden = { type: "password", autoComplete: "new-password", maxLength: 4000 }
  return (
    <Frame
      step="connect"
      m={m}
      title={reconnecting ? <Trans>Reconnect {provider}</Trans> : <Trans>Connect {provider}</Trans>}
      text={
        reconnecting ? (
          <Trans>
            {provider} stopped accepting the token. Enter a new token for the same account; the migration continues
            where it stopped.
          </Trans>
        ) : (
          <Trans>Yuva reads {provider} with an API token you create in your own account, and only reads.</Trans>
        )
      }
    >
      {!reconnecting && <FollowsNotice m={m} />}
      {reconnecting && m.state_reason && !result?.ok && <Note danger>{m.state_reason}</Note>}
      {(connected || result?.ok) && (
        <Ready
          m={m}
          resumed={reconnecting || !!m.started_at}
          title={
            <>
              <Trans>Connected to {provider}</Trans>
              {folders.data && (
                <>
                  {" · "}
                  <Plural value={count} one="# folder" other="# folders" />
                </>
              )}
            </>
          }
        />
      )}
      <Guide title={<Trans>Create an API token in {provider}</Trans>} steps={guide.steps} preset={preset} />
      {m.actions.includes("set_credentials") && (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (ready) run.mutate()
          }}
        >
          {connected && (
            <p className="text-sm text-muted-foreground">
              <Trans>Enter a token again only to change it.</Trans>
            </p>
          )}
          <FieldGroup>
            {has("base_url") && (
              <TextField
                {...field("base_url")}
                type="url"
                maxLength={2000}
                placeholder="https://help.example.com"
                label={<Trans>Address of your {provider}</Trans>}
                hint={<Trans>The HTTPS address you open it at, such as https://help.example.com.</Trans>}
              />
            )}
            {has("account") && (
              <TextField
                {...field("account")}
                inputMode="numeric"
                maxLength={18}
                placeholder="1"
                label={<Trans>Account number</Trans>}
              />
            )}
            {has("subdomain") && (
              <TextField {...field("subdomain")} maxLength={63} placeholder="acme" label={<Trans>Subdomain</Trans>} />
            )}
            {has("region") && (
              <PickField
                id="migration-region"
                label={<Trans>Region</Trans>}
                value={region}
                options={REGIONS}
                onChange={setRegion}
              />
            )}
            {has("website_id") && (
              <TextField
                {...field("website_id")}
                maxLength={36}
                placeholder="00000000-0000-0000-0000-000000000000"
                label={<Trans>Website</Trans>}
              />
            )}
            <TextField
              {...field("token")}
              {...hidden}
              label={<Trans>API token</Trans>}
              hint={<Trans>Stored encrypted and never shown again, not even to you.</Trans>}
            />
            {has("secret") && (
              <TextField
                {...field("secret")}
                {...hidden}
                label={has("website_id") ? <Trans>Key</Trans> : <Trans>Second secret</Trans>}
              />
            )}
          </FieldGroup>
          <p className="text-sm text-muted-foreground">
            <Trans>
              Yuva only reads. Its connection sends {provider} nothing but read requests, and the token only to{" "}
              {provider}'s API, so no ticket, customer or setting changes.
            </Trans>{" "}
            <Trans>Yuva deletes its token when the migration ends.</Trans>
          </p>
          <TestFailure result={result} provider={provider} host={m.credentials?.server.host ?? provider} />
          <ErrorAlert error={run.error} />
          {!result?.ok && <TestButton again={!!result} busy={run.isPending} ready={ready} />}
        </form>
      )}
    </Frame>
  )
}
