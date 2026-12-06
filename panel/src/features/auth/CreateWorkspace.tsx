import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { Navigate, useNavigate } from "react-router"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { AuthLayout } from "@/features/auth/AuthLayout"
import { SignOutButton } from "@/features/auth/Entry"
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
  const navigate = useNavigate()
  const askName = !me.person.name.trim()
  const [person, setPerson] = useState("")
  const [name, setName] = useState(() => workspaceNameFromEmail(me.person.email))
  const create = useMutation({
    mutationFn: async () => {
      if (askName) qc.setQueryData(meKey, await unwrap(api.PATCH("/v1/me", { body: { name: person.trim() } })))
      const ws = await unwrap(api.POST("/v1/workspaces", { body: { name: name.trim() } }))
      await qc.invalidateQueries({ queryKey: meKey })
      return ws
    },
    onSuccess: (ws) => onCreated(ws.id),
  })
  const reasons: Record<string, string> = {
    workspace_limit: t`You have created as many workspaces as this server allows. Delete one you no longer use, or ask to be invited to another.`,
    rate_limited: t`Too many workspaces were created from your network today. Try again tomorrow.`,
    signup_closed: t`This server no longer lets people create workspaces. Ask your team for an invitation.`,
  }
  const error = create.error
  return (
    <AuthLayout
      title={<Trans>Create your workspace</Trans>}
      description={
        <Trans>
          A workspace holds your team, inboxes and conversations. You are its owner and can invite others later.
        </Trans>
      }
      footer={
        back ? (
          <Button variant="ghost" onClick={() => void navigate(back)}>
            <Trans>Cancel</Trans>
          </Button>
        ) : (
          <SignOutButton />
        )
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          create.mutate()
        }}
      >
        <FieldGroup>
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
              />
              <FieldDescription>
                <Trans>Shown to your team and to customers you reply to</Trans>
              </FieldDescription>
            </Field>
          )}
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
          </Field>
          <ErrorAlert error={(error instanceof ApiError && error.code && reasons[error.code]) || error} />
          <Button type="submit" disabled={create.isPending || !name.trim() || (askName && !person.trim())}>
            <Trans>Create workspace</Trans>
          </Button>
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
