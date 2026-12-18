import { Trans } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { CheckIcon, CircleAlertIcon } from "lucide-react"
import { useEffect, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { connectionOrigin, forget, remember, remembered } from "@/features/account/connections"
import { PersonGate } from "@/features/account/PersonGate"
import { accountKeys, useReaderAccount } from "@/features/account/queries"
import { AuthLayout, Pair, StateIcon } from "@/features/auth/AuthLayout"
import { SignInPage } from "@/features/auth/SignInPage"
import { TextField } from "@/features/settings/inputs"
import { useQueryParams } from "@/hooks/use-query"
import { api, ApiError, unwrap, type ReaderAccount, type ReaderToken } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { useSignOut } from "@/lib/session"

type Target = { channel: string; origin: string; host: string }

function SiteMark({ host }: { host: string }) {
  return (
    <span className="grid size-10 place-items-center rounded-lg bg-chart-1/10 text-lg font-medium text-chart-1">
      {[...host.replace(/^(www|docs)\./, "")][0]?.toLocaleUpperCase()}
    </span>
  )
}

function Consent({ account, channel, origin, host }: Target & { account: ReaderAccount }) {
  const qc = useQueryClient()
  const errorText = useErrorText()
  const signOut = useSignOut()
  const id = `${channel} ${origin}`
  const [name, setName] = useState("")
  const [auto] = useState(() => remembered().includes(id))
  const email = account.email
  const connect = useMutation({
    mutationFn: async (): Promise<ReaderToken> => {
      if (!account.name && name.trim())
        qc.setQueryData(accountKeys.account, await unwrap(api.PATCH("/v1/account", { body: { name: name.trim() } })))
      return unwrap(api.POST("/v1/account/reader-tokens", { body: { channel_key: channel, origin } }))
    },
    onSuccess: (token) => {
      remember(id)
      window.opener?.postMessage(token, token.origin)
      window.close()
    },
    onError: () => forget(id),
  })
  const run = connect.mutate
  useEffect(() => {
    if (auto && window.opener) run()
  }, [auto, run])

  const err = connect.error
  if (err instanceof ApiError && (err.status === 403 || err.status === 404))
    return (
      <AuthLayout
        icon={
          <StateIcon tone="late">
            <CircleAlertIcon />
          </StateIcon>
        }
        title={<Trans>This site cannot connect</Trans>}
        description={
          err.code === "discussions_off" ? (
            <Trans>Discussions are turned off for {host}.</Trans>
          ) : err.code === "origin_not_allowed" ? (
            <Trans>{host} is not one of the sites this documentation channel allows.</Trans>
          ) : err.status === 404 ? (
            <Trans>The documentation channel of {host} no longer exists.</Trans>
          ) : (
            errorText(err)
          )
        }
      >
        <Button variant="outline" onClick={() => window.close()}>
          <Trans>Close the window</Trans>
        </Button>
        {err.code === "discussions_off" && (
          <p className="text-xs text-muted-foreground">
            <Trans>When discussions open again, you can connect with the same button.</Trans>
          </p>
        )}
      </AuthLayout>
    )
  if (connect.isSuccess)
    return (
      <AuthLayout
        icon={
          <StateIcon tone="good">
            <CheckIcon />
          </StateIcon>
        }
        title={<Trans>Connected</Trans>}
        description={<Trans>You can close this window and go back to {host}.</Trans>}
      />
    )
  if (auto && window.opener && !err)
    return (
      <AuthLayout
        icon={<Spinner className="size-6 text-primary" />}
        title={<Trans>Connecting to {host}…</Trans>}
        description={
          <Trans>You connected to this site from this browser before; the window closes by itself in a moment.</Trans>
        }
      />
    )
  return (
    <AuthLayout
      icon={<Pair from={<SiteMark host={host} />} />}
      title={<Trans>Connect to {host}</Trans>}
      description={
        <Trans>
          You can then write, vote and follow discussions there. The team behind {host} sees your name and e-mail
          address when you write; other readers see only your name.
        </Trans>
      }
      footer={
        <>
          <span className="break-all text-muted-foreground">{email}</span>
          <Button variant="ghost" onClick={() => void signOut()}>
            <Trans>Use another address</Trans>
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          run()
        }}
      >
        {!account.name && (
          <FieldGroup>
            <TextField
              id="connect-name"
              label={<Trans>Your name</Trans>}
              hint={<Trans>Shown on your posts. Leave it empty to show as “Reader”.</Trans>}
              maxLength={200}
              autoComplete="name"
              value={name}
              onChange={setName}
            />
          </FieldGroup>
        )}
        {!window.opener && (
          <p role="alert" className="text-sm text-destructive">
            <Trans>This window lost the page that opened it. Close it and sign in again from {host}.</Trans>
          </p>
        )}
        <ErrorAlert error={err} />
        <Button type="submit" disabled={connect.isPending || !window.opener}>
          {connect.isPending && <Spinner data-icon="inline-start" />}
          <Trans>Connect</Trans>
        </Button>
        <Button type="button" variant="ghost" onClick={() => window.close()}>
          <Trans>Cancel</Trans>
        </Button>
      </form>
    </AuthLayout>
  )
}

function Connected(target: Target) {
  const account = useReaderAccount()
  if (account.data) return <Consent account={account.data} {...target} />
  return account.error ? <ErrorAlert error={account.error} onRetry={() => void account.refetch()} /> : null
}

export function ConnectPage() {
  const params = useQueryParams()
  const channel = params.get("channel") ?? ""
  const origin = connectionOrigin(params.get("origin")) || connectionOrigin(document.referrer)
  const host = origin ? new URL(origin).host : ""
  if (!channel || !origin)
    return (
      <AuthLayout
        title={<Trans>This link is incomplete</Trans>}
        description={<Trans>Open it from the sign-in button of a documentation page.</Trans>}
      />
    )
  return (
    <PersonGate
      signIn={
        <SignInPage
          reader={{
            title: <Trans>Sign in to join the discussion</Trans>,
            description: (
              <Trans>
                {host} uses Yuva for its discussions. Sign in or create an account with your e-mail address; we e-mail
                you a one-time code.
              </Trans>
            ),
          }}
        />
      }
    >
      {() => <Connected channel={channel} origin={origin} host={host} />}
    </PersonGate>
  )
}
