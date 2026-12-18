import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { CircleAlertIcon, LockIcon } from "lucide-react"
import { useState } from "react"
import { Navigate, useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { AuthLayout } from "@/features/auth/AuthLayout"
import { SignOutButton } from "@/features/auth/Entry"
import { FocusField, HeaderPreview, type Focus } from "@/features/auth/FocusField"
import { workspaceNameFromEmail } from "@/features/auth/workspaceName"
import { api, ApiError, unwrap, useSignup, type Me } from "@/lib/api"
import { meKey, useSession } from "@/lib/session"

export function CreateWorkspace({
  me,
  back,
  onCreated,
}: {
  me: Me
  back?: string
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
      wide
      context={me.person.email}
      title={<Trans>Create your workspace</Trans>}
      description={
        <Trans>
          A workspace holds your team, inboxes and conversations. You are its owner and can invite others later.
        </Trans>
      }
      band={<HeaderPreview name={name.trim()} person={person.trim() || me.person.name || me.person.email} />}
      actions={
        <Button type="submit" form="new-workspace" disabled={create.isPending || !ready}>
          {create.isPending && <Spinner data-icon="inline-start" />}
          <Trans>Create workspace</Trans>
        </Button>
      }
      footer={
        <>
          <span className="text-muted-foreground">
            <Trans>
              Waiting for an invitation? Open the link in the e-mail; you do not need to create a workspace.
            </Trans>
          </span>
          {back ? (
            <Button variant="ghost" onClick={() => void navigate(back)}>
              <Trans>Cancel</Trans>
            </Button>
          ) : (
            <SignOutButton />
          )}
        </>
      }
    >
      <form
        id="new-workspace"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready) create.mutate()
        }}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="workspace">
              <Trans>Workspace name</Trans>
            </FieldLabel>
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
              <FieldDescription>
                <Trans>We suggested it from the domain of your e-mail address; change it as you like.</Trans>
              </FieldDescription>
            )}
          </Field>
          {askName && (
            <Field>
              <FieldLabel htmlFor="person">
                <Trans>Your name</Trans>
              </FieldLabel>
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
              <FieldDescription>
                <Trans>Shown to your team and to customers you reply to</Trans>
              </FieldDescription>
            </Field>
          )}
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
        </FieldGroup>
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
