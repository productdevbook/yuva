import { Trans } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ArrowLeftIcon, ExternalLinkIcon, ShieldCheckIcon } from "lucide-react"
import { useState } from "react"
import { Navigate, useSearchParams } from "react-router"

import { AuthLayout } from "@/features/auth/AuthLayout"
import { CodeStep } from "@/features/auth/CodeStep"
import { EmailStep } from "@/features/auth/EmailStep"
import { useSsoErrorText } from "@/features/auth/ssoError"
import { Button } from "@/components/ui/button"
import { ErrorAlert } from "@/components/ErrorAlert"
import { isLocale, i18n } from "@/i18n"
import { api, unwrap, useSignup, type Me } from "@/lib/api"
import { safeNext } from "@/lib/next"
import { meKey, useMe } from "@/lib/session"
import { startSso } from "@/lib/sso"

function hostOf(url: string) {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

export function SignInPage({ reader }: { reader?: { title: React.ReactNode; description: React.ReactNode } }) {
  const me = useMe()
  const qc = useQueryClient()
  const signup = useSignup()
  const [params, setParams] = useSearchParams()
  const next = safeNext(params.get("next"))
  const ssoError = useSsoErrorText()(params.get("sso_error"))
  const create = signup === "open" && params.get("signup") === "1"
  const [email, setEmail] = useState("")
  const [step, setStep] = useState<"email" | "code" | "sso">("email")
  const [sso, setSso] = useState<{ url: string; required: boolean }>()
  const [resent, setResent] = useState(false)
  const done = (data: Me) => qc.setQueryData(meKey, data)

  const request = useMutation({
    mutationFn: async () => {
      if (!reader && step === "email") {
        const start = await startSso(email, next)
        if (start.sso && start.authorization_url) {
          setSso({ url: start.authorization_url, required: start.required === true })
          return "sso" as const
        }
      }
      const locale = isLocale(i18n.locale) ? i18n.locale : "en"
      await unwrap(api.POST("/v1/auth/code", { body: { email, locale, ...(reader ? { reader: true } : {}) } }))
      return "code" as const
    },
    onSuccess: (to) => {
      setResent(to === "code" && step === "code")
      setStep(to)
    },
  })
  const restart = () => {
    setStep("email")
    setResent(false)
    request.reset()
  }
  const clearSsoError = () =>
    setParams(
      (p) => {
        p.delete("sso_error")
        return p
      },
      { replace: true }
    )

  if (me.data && !reader) return <Navigate to={next} replace />

  const address = <span className="font-medium break-words text-foreground">{email}</span>
  const again = (label: React.ReactNode) => (
    <>
      <Button variant="ghost" onClick={restart}>
        <ArrowLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
        <Trans>Change address</Trans>
      </Button>
      <Button variant="ghost" disabled={request.isPending} onClick={() => request.mutate()}>
        {label}
      </Button>
    </>
  )

  if (step === "code")
    return (
      <AuthLayout
        title={<Trans>Check your e-mail</Trans>}
        description={<Trans>We sent a 6-digit code to {address}. It is valid for 10 minutes.</Trans>}
        footer={again(<Trans>Send a new code</Trans>)}
      >
        <CodeStep email={email} resent={resent} error={request.error} onSignedIn={done} />
      </AuthLayout>
    )
  if (step === "sso" && sso) {
    const provider = hostOf(sso.url)
    return (
      <AuthLayout
        title={<Trans>Sign in with your organisation</Trans>}
        description={
          sso.required ? (
            <Trans>Your organisation requires this sign-in for its workspace.</Trans>
          ) : (
            <Trans>{address} signs in through your organisation's identity provider.</Trans>
          )
        }
        footer={again(<Trans>Use a code instead</Trans>)}
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3 rounded-lg border bg-band p-3 text-sm">
            <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <div className="flex min-w-0 flex-col">
              <span className="font-medium break-words">{email}</span>
              <span className="break-words text-muted-foreground">
                <Trans>Identity provider: {provider}</Trans>
              </span>
            </div>
          </div>
          <ErrorAlert error={request.error} />
          <Button autoFocus onClick={() => window.location.assign(sso.url)}>
            <Trans>Continue with your organisation's sign-in</Trans>
            <ExternalLinkIcon data-icon="inline-end" />
          </Button>
          {sso.required && (
            <p className="text-xs text-muted-foreground">
              <Trans>
                If you sign in with a code, your organisation's workspace does not open; your other workspaces do.
              </Trans>
            </p>
          )}
        </div>
      </AuthLayout>
    )
  }
  return (
    <AuthLayout
      title={
        reader ? (
          reader.title
        ) : create ? (
          <Trans>Create your Yuva account</Trans>
        ) : signup === "open" ? (
          <Trans>Sign in or create an account</Trans>
        ) : (
          <Trans>Sign in to Yuva</Trans>
        )
      }
      description={
        reader ? (
          reader.description
        ) : signup === "invite" ? (
          <Trans>Yuva on this server is invite only. Ask your team for an invitation.</Trans>
        ) : (
          <Trans>We e-mail you a one-time code. No password to remember.</Trans>
        )
      }
    >
      <EmailStep
        email={email}
        onEmail={setEmail}
        busy={request.isPending}
        error={request.error ?? ssoError}
        onRetry={ssoError && !request.error ? clearSsoError : undefined}
        onSubmit={() => request.mutate()}
        onSignedIn={done}
      />
    </AuthLayout>
  )
}
