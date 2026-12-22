import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { FingerprintIcon, GlobeIcon, MailIcon, MessageCircleIcon } from "lucide-react"
import { Link, useRouter } from "@hamur/adapter-react"

import { Facts } from "@/components/Facts"
import { Page } from "@/components/Page"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Side } from "@/components/Side"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { AccountBox } from "@/features/account/AccountBox"
import { AppsBox } from "@/features/account/AppsBox"
import { InvitesBox } from "@/features/account/InvitesBox"
import { SessionsBox } from "@/features/account/SessionsBox"
import { SignedInAppsBox } from "@/features/account/SignedInApps"
import { Workspaces } from "@/features/account/Workspaces"
import { DeleteAccount } from "@/features/auth/DeleteAccount"
import { api, unwrap, type Availability } from "@/lib/api"
import { useClockTime, useSetAvailability } from "@/lib/availability"
import { useLanguageName } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession, useSignOut } from "@/lib/session"

const linkClass = "font-medium text-primary underline-offset-4 hover:underline"

function Aside() {
  const { t } = useLingui()
  const { me } = useSession()
  const language = useLanguageName()
  const setAvailability = useSetAvailability()
  const passkeys = useQuery({
    queryKey: keys.passkeys,
    queryFn: () => unwrap(api.GET("/v1/me/passkeys")).then((r) => r.items),
  })
  const n = passkeys.data?.length ?? 0
  const p = me.person
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const clock = useClockTime()
  const awayUntil = p.availability === "away" && p.availability_until ? clock(p.availability_until) : ""
  return (
    <>
      <Side title={<Trans>Profile</Trans>}>
        <div className="flex items-center gap-3">
          <PersonAvatar name={p.name || p.email} size="lg" src={p.avatar_url} />
          <span className="text-muted-foreground">
            {p.avatar_url ? <Trans>Your photo, seen by your teammates</Trans> : <Trans>No photo yet</Trans>}
          </span>
        </div>
        <Facts
          rows={[
            [t`Name`, p.name || "—"],
            [t`Language`, language(p.locale)],
            [t`Time zone`, p.time_zone ?? t`This device's (${zone})`],
          ]}
        />
        <p className="text-muted-foreground">
          <Trans>
            Your name and language are the same in every workspace; title and signature are kept per workspace.
          </Trans>
        </p>
        <Link to="/settings/profile" className={linkClass}>
          <Trans>Edit profile</Trans>
        </Link>
      </Side>
      <Side title={<Trans>Your status</Trans>}>
        <ToggleGroup
          variant="outline"
          aria-label={t`Your status`}
          className="self-start"
          value={[p.availability]}
          onValueChange={([next]: string[]) =>
            next && next !== p.availability && setAvailability.mutate(next as Availability)
          }
        >
          <ToggleGroupItem value="auto">
            <Trans>Automatic</Trans>
          </ToggleGroupItem>
          <ToggleGroupItem value="away">
            <Trans>Away</Trans>
          </ToggleGroupItem>
        </ToggleGroup>
        {awayUntil && (
          <p className="font-medium text-warn">
            <Trans>Away until {awayUntil}, then automatic again.</Trans>
          </p>
        )}
        <p className="text-muted-foreground">
          <Trans>
            In working hours, with the panel open, you show as online in live chats. While away you never show as
            online.
          </Trans>
        </p>
      </Side>
      <Side title={<Trans>Sign-in methods</Trans>}>
        <ul className="flex flex-col gap-2">
          <li className="flex items-center gap-2">
            <MailIcon className="size-4 shrink-0 text-muted-foreground" />
            <Trans>E-mail code</Trans>
            <span className="text-muted-foreground">
              <Trans>always</Trans>
            </span>
          </li>
          <li className="flex items-center gap-2">
            <FingerprintIcon className="size-4 shrink-0 text-muted-foreground" />
            <Link to="/settings/profile" className={linkClass}>
              {n > 0 ? <Plural value={n} one="# passkey" other="# passkeys" /> : <Trans>Add a passkey</Trans>}
            </Link>
          </li>
        </ul>
      </Side>
      <Side title={<Trans>Reader account</Trans>}>
        <p className="text-muted-foreground">
          <Trans>The discussions you write in on documentation sites and the ones you follow.</Trans>
        </p>
        <div className="flex items-center gap-2">
          <MessageCircleIcon className="size-4 shrink-0 text-muted-foreground" />
          <Link to="/account?tab=discussions" className={linkClass}>
            <Trans>My discussions</Trans>
          </Link>
          <span className="text-muted-foreground">·</span>
          <Link to="/account?tab=following" className={linkClass}>
            <Trans>Following</Trans>
          </Link>
        </div>
      </Side>
      <Side title={<Trans>This server</Trans>}>
        <span className="flex items-center gap-2">
          <GlobeIcon className="size-4 shrink-0 text-muted-foreground" />
          <code className="text-sm break-all">{window.location.host}</code>
        </span>
      </Side>
    </>
  )
}

function OnlyOwner({ name, onTeam }: { name: string; onTeam: () => void }) {
  return (
    <span className="text-late">
      <Trans>
        You are the only owner of {name}; first{" "}
        <button type="button" className={linkClass} onClick={onTeam}>
          make someone else an owner
        </button>
        .
      </Trans>
    </span>
  )
}

export function MemberAccount() {
  const { me, switchWorkspace } = useSession()
  const signOut = useSignOut()
  const { replace } = useRouter()
  const p = me.person
  const n = me.memberships.length
  const owned = me.memberships.find((m) => m.only_owner)
  return (
    <Page
      title={<Trans>Account</Trans>}
      actions={
        <Button variant="outline" onClick={() => void signOut().then(() => replace("/sign-in", { block: false }))}>
          <Trans>Sign out</Trans>
        </Button>
      }
      aside={<Aside />}
    >
      <header className="flex items-center gap-3">
        <PersonAvatar name={p.name || p.email} size="lg" src={p.avatar_url} />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-2xl">{p.name || p.email}</span>
          <span className="text-sm break-words text-muted-foreground">
            {p.email} · <Plural value={n} one="member of # workspace" other="member of # workspaces" />
          </span>
        </div>
      </header>
      <InvitesBox />
      <Workspaces />
      <SessionsBox />
      <SignedInAppsBox />
      <AppsBox />
      <AccountBox
        danger
        title={<Trans>Delete your account</Trans>}
        text={
          <Trans>
            You leave every workspace; your sessions, passkeys and notification settings are deleted. Messages you wrote
            stay in their conversations, and your personal mailboxes wait unread until an owner or admin hands them
            over. This cannot be undone.
          </Trans>
        }
        foot={
          <>
            <span className="min-w-0 flex-1">
              {owned ? (
                <OnlyOwner name={owned.workspace.name} onTeam={() => switchWorkspace(owned.workspace.id, "/team")} />
              ) : (
                <Trans>If you are the only owner of a workspace, make someone else an owner there first.</Trans>
              )}
            </span>
            <DeleteAccount email={p.email} disabled={!!owned} />
          </>
        }
      />
    </Page>
  )
}
