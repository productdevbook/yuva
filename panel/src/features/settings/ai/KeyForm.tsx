import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { RadioList } from "@/components/SettingsBlocks"
import { CardBody, SaveCard } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import { FieldDescription } from "@/components/ui/field"
import { useAiMutations } from "@/features/settings/ai/queries"
import { PROVIDERS, refusesKey, useAiError, wantsWorkspace } from "@/features/settings/ai/text"
import { TextField } from "@/features/settings/inputs"
import type { AiConnection, AiProvider, AiRegion } from "@/lib/api"

function Out({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="font-medium text-primary">
      {children}
    </a>
  )
}

function WhatIsSent({ provider }: { provider: AiProvider }) {
  const { name, terms } = PROVIDERS[provider]
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border bg-band px-3 py-2.5 text-[13px]">
      <p className="font-medium">
        <Trans>What is sent to {name}, under your own account</Trans>
      </p>
      <ul className="flex list-disc flex-col gap-0.5 ps-4 text-muted-foreground">
        <li>
          <Trans>The latest messages of a conversation the agent works on</Trans>
        </li>
        <li>
          <Trans>Your instructions, and the articles and texts it answers from</Trans>
        </li>
      </ul>
      <p className="text-muted-foreground">
        <Trans>
          The contact’s name, address, notes and files stay in Yuva. E-mail addresses, card numbers and IBANs in a
          message are masked.
        </Trans>
      </p>
      <p className="flex flex-wrap gap-x-3">
        {terms.map((href, n) => (
          <Out key={href} href={href}>
            {n === 0 ? <Trans>How {name} handles data</Trans> : <Trans>How long {name} keeps it</Trans>}
          </Out>
        ))}
      </p>
    </div>
  )
}

export function KeyForm({ connection, onDone }: { connection?: AiConnection; onDone?: () => void }) {
  const { t } = useLingui()
  const { connect } = useAiMutations()
  const errorText = useAiError()
  const [provider, setProvider] = useState<AiProvider>(connection?.provider ?? "anthropic")
  const [region, setRegion] = useState<AiRegion>(connection?.region ?? "global")
  const [key, setKey] = useState("")
  const [workspace, setWorkspace] = useState(connection?.provider_workspace_id ?? "")
  const [asked, setAsked] = useState(!!connection?.provider_workspace_id)
  const { name, keys } = PROVIDERS[provider]
  const claude = provider === "anthropic"
  const [error, setError] = useState<unknown>()
  const missing = wantsWorkspace(error)
  const refused = !missing && refusesKey(error)
  const change = <T,>(set: (value: T) => void) => {
    return (value: T) => {
      setError(undefined)
      set(value)
    }
  }
  const save = () => {
    setError(undefined)
    connect.mutate(
      {
        provider,
        key: key.trim(),
        ...(claude ? workspace.trim() && { provider_workspace_id: workspace.trim() } : { region }),
      },
      {
        onSuccess: onDone,
        onError: (err) => {
          setError(err)
          if (wantsWorkspace(err)) setAsked(true)
        },
        onSettled: connect.reset,
      }
    )
  }
  return (
    <SaveCard
      title={connection ? <Trans>Replace the API key</Trans> : <Trans>Connect Claude or OpenAI</Trans>}
      text={
        connection ? (
          <Trans>The present key stays until the new one has passed the test. The budget and the texts stay too.</Trans>
        ) : (
          <Trans>The AI agent works with your own key. The provider bills you directly.</Trans>
        )
      }
      note={<Trans>The key is tested first, stored encrypted and never shown again.</Trans>}
      submit={connection ? <Trans>Replace</Trans> : <Trans>Connect</Trans>}
      changed={!!key.trim()}
      saving={connect.isPending}
      locked={connect.isPending}
      after={
        connect.isPending && (
          <CardBody className="border-t">
            <p role="status" className="text-[13px] text-muted-foreground">
              <Trans>Testing the key at {name}. This can take a minute.</Trans>
            </p>
          </CardBody>
        )
      }
      error={missing || refused ? undefined : errorText(error)}
      onSave={save}
      onCancel={onDone}
      extra={
        onDone && !key.trim() ? (
          <Button type="button" variant="outline" size="sm" onClick={onDone}>
            <Trans>Cancel</Trans>
          </Button>
        ) : undefined
      }
    >
      <RadioList
        id="ai-provider"
        label={t`Provider`}
        row
        value={provider}
        options={[
          { value: "anthropic", title: PROVIDERS.anthropic.name },
          { value: "openai", title: PROVIDERS.openai.name },
        ]}
        onChange={change(setProvider)}
      />
      <WhatIsSent provider={provider} />
      {claude ? (
        <FieldDescription>
          <Trans>
            Where Claude processes the requests is set in your Claude workspace. US only costs 10% more there.
          </Trans>
        </FieldDescription>
      ) : (
        <div className="flex flex-col gap-1.5">
          <RadioList
            id="ai-region"
            label={t`Region`}
            row
            value={region}
            options={[
              { value: "global", title: <Trans>Worldwide</Trans> },
              { value: "us", title: <Trans>United States</Trans> },
              { value: "eu", title: <Trans>European Union</Trans> },
            ]}
            onChange={change(setRegion)}
          />
          <FieldDescription>
            <Trans>
              The United States and the European Union need a key of a project made for that region and cost 10% more.
            </Trans>
          </FieldDescription>
        </div>
      )}
      <TextField
        id="ai-key"
        type="password"
        autoComplete="off"
        spellCheck={false}
        maxLength={500}
        dir="ltr"
        label={<Trans>API key</Trans>}
        hint={
          <Out href={keys}>
            <Trans>Create a key at {name}</Trans>
          </Out>
        }
        error={refused && errorText(error)}
        value={key}
        onChange={change(setKey)}
      />
      {claude && asked && (
        <TextField
          id="ai-workspace"
          autoFocus={missing}
          autoComplete="off"
          spellCheck={false}
          maxLength={100}
          dir="ltr"
          label={<Trans>Claude workspace ID</Trans>}
          error={missing && errorText(error)}
          value={workspace}
          onChange={change(setWorkspace)}
        />
      )}
    </SaveCard>
  )
}
