import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link, useRouter } from "@hamur/adapter-react"

import { MailIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { SignedInAppsCard } from "@/features/account/SignedInApps"
import { DeleteAccount } from "@/features/auth/DeleteAccount"
import { Card, CardPreview, DangerCard, PreviewBox, SaveCard } from "@/components/SettingsCard"
import { Lead } from "@/components/SettingsBlocks"
import { TextField } from "@/features/settings/inputs"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { NameCard, Photo, ZoneCard } from "@/features/settings/you/ProfileCards"
import { Passkeys, usePasskeys } from "@/features/settings/you/Passkeys"
import { Sessions, useSessions } from "@/features/settings/you/Sessions"
import { SlackAccount } from "@/features/settings/you/SlackAccount"
import { api, unwrap } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { keys } from "@/lib/keys"
import { useSession, useSignOut } from "@/lib/session"
import { useInboxes, useMembers } from "@/lib/workspace"

function TitleCard({ now }: { now: string }) {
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
  const { me } = useSession()
  const product = useInboxes().data?.[0]?.name
  const shown = title.trim()
  return (
    <SaveCard
      title={<Trans>Job title</Trans>}
      text={
        <Trans>
          In {workspace} only; your <Link to="/settings/signature">signature</Link> can show it.
        </Trans>
      }
      preview={
        <CardPreview
          icon={<MailIcon />}
          label={
            product ? (
              <Trans>At the end of your replies from {product}</Trans>
            ) : (
              <Trans>At the end of your replies</Trans>
            )
          }
        >
          <PreviewBox>
            <div className="flex flex-col text-[13px]">
              <p>
                <Trans>Kind regards,</Trans>
              </p>
              <p className="font-semibold">{me.person.name || me.person.email}</p>
              {shown && <p className="w-fit rounded bg-primary/10 px-1">{shown}</p>}
              <p>{workspace}</p>
            </div>
          </PreviewBox>
        </CardPreview>
      }
      changed={title.trim() !== now}
      saving={save.isPending}
      error={save.error}
      onSave={() => save.mutate()}
      onCancel={() => setTitle(now)}
    >
      <TextField
        id="profile-title"
        label={<Trans>Job title</Trans>}
        maxLength={100}
        value={title}
        onChange={setTitle}
      />
    </SaveCard>
  )
}

export function ProfilePage() {
  const { i18n } = useLingui()
  const text = useEnumText()
  const { me, membership } = useSession()
  const { replace } = useRouter()
  const signOut = useSignOut()
  const mine = useMembers().data?.find((m) => m.id === membership.member_id)
  const passkeys = usePasskeys().data?.length ?? 0
  const devices = useSessions().data?.length ?? 0
  const role = text.role[membership.role]
  const since =
    mine && new Intl.DateTimeFormat(i18n.locale, { month: "long", year: "numeric" }).format(new Date(mine.created_at))
  return (
    <SettingsPage
      part="profile"
      title={me.person.name || me.person.email}
      icon={<Photo name={me.person.name || me.person.email} url={me.person.avatar_url} size="lg" />}
      intro={
        since ? (
          <Trans>
            {role} · member since {since}
          </Trans>
        ) : (
          role
        )
      }
      actions={
        <Button variant="outline" onClick={() => void signOut().then(() => replace("/sign-in", { block: false }))}>
          <Trans>Sign out</Trans>
        </Button>
      }
    >
      <Lead>
        {passkeys > 0 ? (
          <Plural
            value={passkeys}
            one="You sign in with a code or # passkey."
            other="You sign in with a code or # passkeys."
          />
        ) : (
          <Trans>You sign in with a code sent to your e-mail.</Trans>
        )}{" "}
        <Plural value={devices} one="You are signed in on # device." other="You are signed in on # devices." />
      </Lead>
      <NameCard />
      {mine && <TitleCard key={mine.title} now={mine.title} />}
      <ZoneCard key={me.person.time_zone} />
      <Card
        title={<Trans>E-mail</Trans>}
        text={<Trans>Your sign-in codes and notification e-mails go to this address. It cannot be changed.</Trans>}
      >
        <p className="text-sm" dir="ltr">
          {me.person.email}
        </p>
      </Card>
      <Passkeys />
      <Sessions />
      <SignedInAppsCard />
      <SlackAccount />
      <DangerCard
        title={<Trans>Delete your account</Trans>}
        text={
          <Trans>
            You leave every workspace; your sign-ins, passkeys and notification settings are deleted. Messages you wrote
            stay in their conversations. This cannot be undone.
          </Trans>
        }
        action={<DeleteAccount email={me.person.email} />}
      />
    </SettingsPage>
  )
}
