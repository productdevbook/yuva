import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { LogOutIcon } from "lucide-react"
import { useState } from "react"
import { Link, useRouter } from "@hamur/adapter-react"

import { ChangeButton, SettingCard, SettingRow } from "@/components/SettingRow"
import { Button } from "@/components/ui/button"
import { SignedInAppsCard } from "@/features/account/SignedInApps"
import { DeleteAccount } from "@/features/auth/DeleteAccount"
import { LinkForm } from "@/features/linking/LinkForm"
import { TextField } from "@/features/settings/inputs"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { NameDialog, Photo, PhotoButtons, ZoneDialog, ZoneRow } from "@/features/settings/you/ProfileCards"
import { Passkeys, usePasskeys } from "@/features/settings/you/Passkeys"
import { Sessions, useSessions } from "@/features/settings/you/Sessions"
import { SlackAccount } from "@/features/settings/you/SlackAccount"
import { api, unwrap } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { keys } from "@/lib/keys"
import { useSession, useSignOut } from "@/lib/session"
import { useMembers } from "@/lib/workspace"

type Editing = "name" | "title" | "zone" | null

function TitleDialog({ now, onClose }: { now: string; onClose: () => void }) {
  const { t } = useLingui()
  const { membership, workspaceId: ws } = useSession()
  const [title, setTitle] = useState(now)
  const save = useChange(
    () =>
      unwrap(
        api.PATCH("/v1/members/{memberId}", {
          params: { path: { memberId: membership.member_id } },
          body: { title: title.trim() },
        })
      ),
    keys.members(ws)
  )
  const workspace = membership.workspace.name
  return (
    <LinkForm
      title={t`Job title`}
      submit={<Trans>Save</Trans>}
      busy={save.isPending}
      ready
      error={save.error}
      onSubmit={() => (title.trim() === now ? onClose() : save.mutate(undefined, { onSuccess: onClose }))}
      onClose={onClose}
    >
      <TextField
        id="profile-title"
        label={<Trans>Job title</Trans>}
        hint={<Trans>In {workspace} only; your signature can show it. Leave it empty to show none.</Trans>}
        autoFocus
        maxLength={100}
        value={title}
        onChange={setTitle}
      />
    </LinkForm>
  )
}

export function ProfilePage() {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const { me, membership } = useSession()
  const { replace } = useRouter()
  const signOut = useSignOut()
  const [editing, setEditing] = useState<Editing>(null)
  const close = () => setEditing(null)
  const mine = useMembers().data?.find((m) => m.id === membership.member_id)
  const passkeys = usePasskeys().data?.length ?? 0
  const devices = useSessions().data?.length ?? 0
  const workspace = membership.workspace.name
  const name = me.person.name || me.person.email
  const since =
    mine && new Intl.DateTimeFormat(i18n.locale, { month: "long", year: "numeric" }).format(new Date(mine.created_at))
  const change = (what: Editing) => (
    <ChangeButton onClick={() => setEditing(what)}>
      <Trans>Change</Trans>
    </ChangeButton>
  )
  return (
    <SettingsPage part="profile" wide intro={<Trans>How the team and customers see you.</Trans>}>
      <SettingCard label={t`Profile`}>
        <SettingRow
          name={<Trans>Name</Trans>}
          value={<bdi>{me.person.name || <span className="text-ink-quiet">{t`Not set`}</span>}</bdi>}
          hint={<Trans>The team and customers see it, in all your workspaces.</Trans>}
          action={change("name")}
        />
        <SettingRow
          name={<Trans>Photo</Trans>}
          value={<Photo name={name} url={me.person.avatar_url} size="lg" />}
          hint={<Trans>PNG, JPEG or WebP, at most 2 MB. Without one, your initials show.</Trans>}
          action={<PhotoButtons />}
        />
        {mine && (
          <SettingRow
            name={<Trans>Job title</Trans>}
            value={mine.title ? <bdi>{mine.title}</bdi> : <span className="text-ink-quiet">{t`Not set`}</span>}
            hint={
              <Trans>
                Only in {workspace}. Your{" "}
                <Link to="/settings/signature" className="font-medium text-link hover:underline">
                  signature
                </Link>{" "}
                can show it.
              </Trans>
            }
            action={change("title")}
          />
        )}
        <ZoneRow action={change("zone")} />
        <SettingRow
          name={<Trans>E-mail</Trans>}
          value={<span dir="ltr">{me.person.email}</span>}
          hint={
            <>
              {passkeys > 0 ? (
                <Plural
                  value={passkeys}
                  one="Sign-in codes come to this address; you also have # passkey."
                  other="Sign-in codes come to this address; you also have # passkeys."
                />
              ) : (
                <Trans>Sign-in codes come to this address. It cannot be changed.</Trans>
              )}{" "}
              <Plural value={devices} one="Signed in on # device." other="Signed in on # devices." />
            </>
          }
        />
        <SettingRow
          name={<Trans>Role</Trans>}
          value={text.role[membership.role]}
          hint={
            since ? (
              <Trans>Member since {since}. Another owner can change your role.</Trans>
            ) : (
              <Trans>Another owner can change your role.</Trans>
            )
          }
        />
      </SettingCard>
      <div className="y-row">
        <Button variant="outline" onClick={() => void signOut().then(() => replace("/sign-in", { block: false }))}>
          <LogOutIcon aria-hidden className="y-i" size={16} />
          <Trans>Sign out</Trans>
        </Button>
      </div>
      <Passkeys />
      <Sessions />
      <SignedInAppsCard />
      <SlackAccount />
      <SettingCard label={t`Danger zone`}>
        <SettingRow
          name={<Trans>Delete your account</Trans>}
          value={<Trans>You leave every workspace.</Trans>}
          hint={
            <Trans>
              Your sign-ins, passkeys and notification settings are deleted; messages you wrote stay. This cannot be
              undone.
            </Trans>
          }
          action={<DeleteAccount email={me.person.email} />}
        />
      </SettingCard>
      {editing === "name" && <NameDialog onClose={close} />}
      {editing === "title" && mine && <TitleDialog now={mine.title} onClose={close} />}
      {editing === "zone" && <ZoneDialog onClose={close} />}
    </SettingsPage>
  )
}
