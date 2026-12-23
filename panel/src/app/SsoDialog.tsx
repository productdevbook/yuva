import { Trans } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { useRoute, useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useQueryString } from "@/hooks/use-query"
import { chosenPath } from "@/lib/autoOpen"
import { storeWorkspace, useSignOut } from "@/lib/session"
import { clearSsoPrompt, startSso, useSsoPrompt } from "@/lib/sso"

export function SsoDialog() {
  const prompt = useSsoPrompt()
  const { replace } = useRouter()
  const next = chosenPath(useRoute()) + useQueryString()
  const signOut = useSignOut()
  const email = prompt?.kind === "required" ? prompt.email : ""
  const go = useMutation({
    mutationFn: async () => {
      const r = await startSso(email, next)
      if (r.sso && r.authorization_url) window.location.assign(r.authorization_url)
    },
  })
  const signIn = useMutation({
    mutationFn: async () => {
      await signOut()
      clearSsoPrompt()
      void replace(`/sign-in?next=${encodeURIComponent(next)}`, { block: false })
    },
  })
  if (!prompt) return null
  const scope = prompt.kind === "scope"
  return (
    <AlertDialog open>
      <AlertDialogContent className="gap-4 p-4">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {scope ? <Trans>Sign in to this workspace</Trans> : <Trans>Sign in through your organisation</Trans>}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {scope ? (
              <Trans>
                You signed in through another workspace's single sign-on, and that sign-in works only there. Sign in
                with an e-mailed code or a passkey to work in this workspace.
              </Trans>
            ) : (
              <Trans>
                This workspace requires single sign-on. Continue with your organisation's sign-in as {email} to keep
                working here.
              </Trans>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ErrorAlert error={scope ? signIn.error : go.error} />
        <AlertDialogFooter>
          {scope && (
            <AlertDialogAction
              variant="outline"
              onClick={() => {
                storeWorkspace(prompt.workspaceId)
                window.location.assign("/")
              }}
            >
              <Trans>Back to the other workspace</Trans>
            </AlertDialogAction>
          )}
          <AlertDialogAction
            disabled={go.isPending || signIn.isPending}
            onClick={() => (scope ? signIn.mutate() : go.mutate())}
          >
            {scope ? (
              <Trans>Sign in to this workspace</Trans>
            ) : (
              <Trans>Continue with your organisation's sign-in</Trans>
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
