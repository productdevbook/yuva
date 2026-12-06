import { Trans } from "@lingui/react/macro"
import { useState } from "react"

import { LinkForm } from "@/features/linking/LinkForm"
import { PickField, TextField } from "@/features/settings/inputs"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type IssueIntegrationCreate, type IssueProvider } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export type Reveal = { name: string; secret: string }

export const NAMES: Record<IssueProvider, string> = { github: "GitHub", linear: "Linear" }

export const secretBox = { type: "password", autoComplete: "off", spellCheck: false } as const

export function TargetField({
  id,
  github,
  value,
  onChange,
}: {
  id: string
  github: boolean
  value: string
  onChange: (v: string) => void
}) {
  return (
    <TextField
      id={id}
      label={<Trans>Default target</Trans>}
      hint={
        github ? (
          <Trans>Where new issues go when nobody picks a repository, as owner/repo.</Trans>
        ) : (
          <Trans>Where new issues go when nobody picks a team, as a team key such as ENG.</Trans>
        )
      }
      placeholder={github ? "owner/repo" : "ENG"}
      autoCapitalize="off"
      spellCheck={false}
      value={value}
      onChange={onChange}
    />
  )
}

export function ConnectDialog({ onClose, onSecret }: { onClose: () => void; onSecret: (r: Reveal) => void }) {
  const { workspaceId: ws } = useSession()
  const [provider, setProvider] = useState<IssueProvider>("github")
  const [name, setName] = useState("")
  const [token, setToken] = useState("")
  const [apiUrl, setApiUrl] = useState("")
  const [target, setTarget] = useState("")
  const github = provider === "github"
  const connect = useChange(
    (body: IssueIntegrationCreate) => unwrap(api.POST("/v1/issue-integrations", { body })),
    keys.issueIntegrations(ws)
  )
  return (
    <LinkForm
      title={<Trans>Connect a tracker</Trans>}
      description={
        <Trans>
          Yuva checks the token with the tracker, stores it encrypted and never shows it again. It needs to read and
          write issues.
        </Trans>
      }
      submit={<Trans>Connect</Trans>}
      busy={connect.isPending}
      ready={!!token.trim()}
      error={connect.error}
      onSubmit={() =>
        connect.mutate(
          {
            provider,
            token: token.trim(),
            name: name.trim() || undefined,
            api_url: github && apiUrl.trim() ? apiUrl.trim() : undefined,
            default_target: target.trim() || undefined,
          },
          {
            onSuccess: (r) => {
              onClose()
              if (r.webhook_secret) onSecret({ name: r.integration.name, secret: r.webhook_secret })
            },
          }
        )
      }
      onClose={onClose}
    >
      <PickField<IssueProvider>
        id="tracker-provider"
        label={<Trans>Tracker</Trans>}
        value={provider}
        options={Object.entries(NAMES) as [IssueProvider, string][]}
        onChange={setProvider}
      />
      <TextField
        {...secretBox}
        id="tracker-token"
        label={github ? <Trans>Fine-grained token</Trans> : <Trans>API key</Trans>}
        hint={
          github ? (
            <Trans>Limit it to the repositories issues go to, with read and write access to Issues.</Trans>
          ) : (
            <Trans>A personal API key from Linear, under Settings, Account, Security and access.</Trans>
          )
        }
        autoFocus
        value={token}
        onChange={setToken}
      />
      {github && (
        <TextField
          id="tracker-api-url"
          label={<Trans>GitHub Enterprise Server API</Trans>}
          hint={<Trans>Leave empty for github.com. Otherwise the server's API, https://host/api/v3.</Trans>}
          type="url"
          placeholder="https://github.example.com/api/v3"
          value={apiUrl}
          onChange={setApiUrl}
        />
      )}
      <TargetField id="tracker-target" github={github} value={target} onChange={setTarget} />
      <TextField
        id="tracker-name"
        label={<Trans>Name</Trans>}
        hint={<Trans>Shown to your team. Optional.</Trans>}
        maxLength={100}
        value={name}
        onChange={setName}
      />
    </LinkForm>
  )
}
