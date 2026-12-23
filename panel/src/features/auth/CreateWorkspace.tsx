import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { CircleAlertIcon, LockIcon } from "lucide-react"
import { useState } from "react"
import { Navigate, useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { AuthLayout } from "@/features/auth/AuthLayout"
import { SignOutButton } from "@/features/auth/Entry"
import { FocusField, type Focus } from "@/features/auth/FocusField"
import { workspaceNameFromEmail } from "@/features/auth/workspaceName"
import { api, ApiError, unwrap, useSignup, type Me } from "@/lib/api"
import { meKey, useSession } from "@/lib/session"

export function CreateWorkspace({
  me,
  back,
  onCancel,
  onCreated,
}: {
  me: Me
  back?: string
  onCancel?: () => void
  onCreated: (workspaceId: string) => void
}) {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { navigate } = useRouter()
  const askName = !me.person.name.trim()
  const [person, setPerson] = useState("")
  const [suggested] = useState(() => workspaceNameFromEmail(me.person.email))
  const [name, setName] = useState(suggested)
  const [focus, setFocus] = useState<Focus>("support")
  const create = useMutation({
    mutationFn: async () => {
      if (askName) qc.setQueryData(meKey, await unwrap(api.PATCH("/v1/me", { body: { name: person.trim() } })))
      const ws = await unwrap(api.POST("/v1/workspaces", { body: { name: name.trim() } }))
      await api.PATCH("/v1/workspace", { params: { header: { "Yuva-Workspace": ws.id } }, body: { focus } })
      await qc.invalidateQueries({ queryKey: meKey })
      return ws
    },
    onSuccess: (ws) => onCreated(ws.id),
  })
  const error = create.error
  const code = error instanceof ApiError ? error.code : undefined
  const limit = code === "workspace_limit"
  const reasons: Record<string, string> = {
    workspace_limit: t`You have created as many workspaces as this server allows. Delete one you no longer use, or ask to be invited to another.`,
    rate_limited: t`Too many workspaces were created from your network today. Try again tomorrow.`,
    signup_closed: t`This server no longer lets people create workspaces. Ask your team for an invitation.`,
  }
  const reason = code && reasons[code]
  const ready = !!name.trim() && !(askName && !person.trim())
  return (
    <AuthLayout
      title={<Trans>Create your workspace</Trans>}
      description={
        <Trans>
          A workspace holds your team, inboxes and conversations. You are its owner and can invite others later.
        </Trans>
      }
      actions={
        <>
          {(back || onCancel) && (
            <Button
              variant="outline"
              size="lg"
              className="y-lg"
              onClick={() => (onCancel ? onCancel() : void navigate(back ?? "/"))}
            >
              <Trans>Cancel</Trans>
            </Button>
          )}
          <Button type="submit" size="lg" className="y-lg" form="new-workspace" disabled={create.isPending || !ready}>
            {create.isPending && <Spinner data-icon="inline-start" />}
            <Trans>Create workspace</Trans>
          </Button>
        </>
      }
      footer={!back && !onCancel && <SignOutButton />}
    >
      <form
        id="new-workspace"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready) create.mutate()
        }}
      >
        {askName && (
          <label className="y-fl">
            <span>
              <Trans>Your name</Trans>
            </span>
            <Input
              id="person"
              autoComplete="name"
              required
              autoFocus
              maxLength={200}
              value={person}
              onChange={(e) => setPerson(e.target.value)}
              placeholder={t`Your first and last name`}
            />
            <small>
              <Trans>Shown to your team and to customers you reply to</Trans>
            </small>
          </label>
        )}
        <label className="y-fl">
          <span>
            <Trans>Workspace name</Trans>
          </span>
          <Input
            id="workspace"
            autoComplete="organization"
            required
            autoFocus={!askName}
            maxLength={200}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t`For example Acme`}
          />
          {suggested && (
            <small>
              <Trans>We suggested it from the domain of your e-mail address; change it as you like.</Trans>
            </small>
          )}
        </label>
        <div className="y-mt16 flex flex-col gap-4">
          <FocusField value={focus} onChange={setFocus} />
          {reason ? (
            <div className="flex flex-col gap-3">
              <Alert variant="destructive" className="bg-late/5">
                {code === "signup_closed" ? <LockIcon /> : <CircleAlertIcon />}
                <AlertDescription>{reason}</AlertDescription>
              </Alert>
              {limit && (
                <Button
                  type="button"
                  variant="outline"
                  className="self-start"
                  onClick={() => void navigate("/account")}
                >
                  <Trans>See your workspaces</Trans>
                </Button>
              )}
            </div>
          ) : (
            <ErrorAlert error={error} />
          )}
        </div>
      </form>
    </AuthLayout>
  )
}

export function NewWorkspacePage() {
  const { me, switchWorkspace } = useSession()
  const signup = useSignup()
  if (!signup) return null
  if (signup === "invite") return <Navigate to="/" replace />
  return <CreateWorkspace me={me} back="/" onCreated={(id) => switchWorkspace(id, "/")} />
}
