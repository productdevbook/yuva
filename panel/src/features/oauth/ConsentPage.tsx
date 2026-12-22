import { Trans } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { Navigate, useRoute } from "@hamur/adapter-react"

import { PersonGate, Unreachable } from "@/features/account/PersonGate"
import { AuthLayout } from "@/features/auth/AuthLayout"
import { CreateWorkspace } from "@/features/auth/CreateWorkspace"
import { Consent } from "@/features/oauth/Consent"
import { MemberAppConsent } from "@/features/oauth/MemberAppConsent"
import { useQueryString } from "@/hooks/use-query"
import { api, ApiError, unwrap, useSignup, type Me } from "@/lib/api"
import { signInPath } from "@/lib/next"

export function Expired() {
  return (
    <AuthLayout
      context={window.location.host}
      title={<Trans>This request has ended</Trans>}
      description={<Trans>This request expired or was already used. Start connecting again from the app.</Trans>}
    />
  )
}

function Request({ id, me }: { id: string; me: Me }) {
  const signup = useSignup()
  const request = useQuery({
    queryKey: ["oauth-request", id],
    queryFn: () => unwrap(api.GET("/v1/oauth/requests/{oauthRequestId}", { params: { path: { oauthRequestId: id } } })),
    retry: false,
    staleTime: Infinity,
  })
  if (request.error instanceof ApiError && (request.error.status === 404 || request.error.status === 400))
    return <Expired />
  if (request.error) return <Unreachable onRetry={() => void request.refetch()} />
  if (!request.data) return null
  if (request.data.workspaces.length === 0 && signup === "open")
    return <CreateWorkspace me={me} onCreated={() => void request.refetch()} />
  const Ask = request.data.first_party ? MemberAppConsent : Consent
  return <Ask key={request.data.id} req={request.data} email={me.person.email} ended={<Expired />} />
}

export function ConsentPage() {
  const { path } = useRoute()
  const search = useQueryString()
  const id = new URLSearchParams(search).get("request")
  return (
    <PersonGate signIn={<Navigate to={signInPath(path, search)} replace />}>
      {(me) => (id ? <Request id={id} me={me} /> : <Expired />)}
    </PersonGate>
  )
}
