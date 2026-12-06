import { Trans, useLingui } from "@lingui/react/macro"
import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useNavigate } from "react-router"

import { SaveForm } from "@/components/SaveForm"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { DeleteAccount } from "@/features/auth/DeleteAccount"
import { TextField } from "@/features/settings/inputs"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { Passkeys } from "@/features/settings/you/Passkeys"
import { Sessions } from "@/features/settings/you/Sessions"
import { SlackAccount } from "@/features/settings/you/SlackAccount"
import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { meKey, useSession, useSignOut } from "@/lib/session"
import { toast } from "@/lib/toast"
import { useMembers } from "@/lib/workspace"

function ProfileForm() {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { me, membership, workspaceId: ws } = useSession()
  const mine = useMembers().data?.find((m) => m.id === membership.member_id)
  const [name, setName] = useState(me.person.name)
  const [typed, setTitle] = useState<string | null>(null)
  const title = typed ?? mine?.title ?? ""
  const renamed = name.trim() !== me.person.name
  const retitled = !!mine && title.trim() !== (mine.title ?? "")
  const save = useChange(async () => {
    if (renamed) qc.setQueryData(meKey, await unwrap(api.PATCH("/v1/me", { body: { name: name.trim() } })))
    if (retitled)
      await unwrap(
        api.PATCH("/v1/members/{memberId}", {
          params: { path: { memberId: membership.member_id } },
          body: { title: title.trim() },
        })
      )
  }, keys.members(ws))
  const workspace = membership.workspace.name
  return (
    <SaveForm
      changed={renamed || retitled}
      saving={save.isPending}
      error={save.error}
      onSave={() => save.mutate(undefined, { onSuccess: () => toast(t`Saved`) })}
    >
      <TextField
        id="profile-name"
        label={<Trans>Name</Trans>}
        hint={<Trans>Shown to your team and to contacts</Trans>}
        autoComplete="name"
        maxLength={200}
        value={name}
        onChange={setName}
      />
      <TextField
        id="profile-title"
        label={<Trans>Job title</Trans>}
        hint={<Trans>In {workspace} only. Your signature can show it.</Trans>}
        maxLength={100}
        disabled={!mine}
        value={title}
        onChange={setTitle}
      />
      <TextField
        id="profile-email"
        label={<Trans>E-mail</Trans>}
        readOnly
        value={me.person.email}
        onChange={() => {}}
      />
    </SaveForm>
  )
}

export function ProfilePage() {
  const { me } = useSession()
  const navigate = useNavigate()
  const signOut = useSignOut()
  return (
    <SettingsPage part="profile">
      <ProfileForm />
      <Passkeys />
      <Sessions />
      <SlackAccount />
      <SettingsPart title={<Trans>Account</Trans>}>
        <Button
          variant="outline"
          className="self-start"
          onClick={() => void signOut().then(() => navigate("/sign-in", { replace: true }))}
        >
          <Trans>Sign out</Trans>
        </Button>
        <DeleteAccount email={me.person.email} />
      </SettingsPart>
    </SettingsPage>
  )
}
