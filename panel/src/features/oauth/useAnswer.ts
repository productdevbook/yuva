import { useMutation } from "@tanstack/react-query"
import { useRoute, useRouter } from "@hamur/adapter-react"

import { useQueryString } from "@/hooks/use-query"
import { api, unwrap, type OAuthApproval, type OAuthRequest } from "@/lib/api"
import { signInPath } from "@/lib/next"
import { useSignOut } from "@/lib/session"

export function useAnswer(req: OAuthRequest) {
  const path = { oauthRequestId: req.id }
  const onSuccess = (r: { redirect_url: string }) => window.location.assign(r.redirect_url)
  const approve = useMutation({
    mutationFn: (body: OAuthApproval) =>
      unwrap(api.POST("/v1/oauth/requests/{oauthRequestId}/approve", { params: { path }, body })),
    onSuccess,
  })
  const deny = useMutation({
    mutationFn: () => unwrap(api.POST("/v1/oauth/requests/{oauthRequestId}/deny", { params: { path } })),
    onSuccess,
  })
  return {
    approve,
    deny,
    error: approve.error ?? deny.error,
    busy: approve.isPending || deny.isPending,
    leaving: approve.isSuccess || deny.isSuccess,
  }
}

export function useSwitchAccount() {
  const signOut = useSignOut()
  const { replace } = useRouter()
  const here = signInPath(useRoute().path, useQueryString())
  return async () => {
    await signOut()
    void replace(here, { block: false })
  }
}
