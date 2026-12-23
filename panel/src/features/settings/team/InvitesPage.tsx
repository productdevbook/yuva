import { Trans, useLingui } from "@lingui/react/macro"
import { MailIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { PickSelect } from "@/components/PickSelect"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ListEmpty } from "@/components/List"
import { SettingCard, SettingLine } from "@/components/SettingRow"
import { SearchRows } from "@/components/SettingsCard"
import { RadioList } from "@/components/SettingsBlocks"
import { LinkForm } from "@/features/linking/LinkForm"
import { TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useInvites } from "@/features/settings/team/queries"
import { TeamTabs } from "@/features/settings/team/TeamTabs"
import { useRoleHint } from "@/features/settings/team/useMemberStatus"
import { useNow } from "@/hooks/use-now"
import { locales } from "@/i18n"
import { api, unwrap, type Invite, type Locale, type Role } from "@/lib/api"
import { ROLES, useEnumText } from "@/lib/enums"
import { formatDate } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { memberName, useMembers } from "@/lib/workspace"

function useSendInvite() {
  const { workspaceId: ws } = useSession()
  return useChange(
    (body: { email: string; role: Role; locale: Locale }) => unwrap(api.POST("/v1/invites", { body })),
    keys.invites(ws)
  )
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function InviteDialog({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const hint = useRoleHint()
  const { isOwner } = useSession()
  const members = useMembers().data ?? []
  const invites = useInvites().data ?? []
  const [email, setEmail] = useState("")
  const [role, setRole] = useState<Role>("agent")
  const [locale, setLocale] = useState<Locale>(i18n.locale in locales ? (i18n.locale as Locale) : "en")
  const [touched, setTouched] = useState(false)
  const send = useSendInvite()
  const sent = email.trim()
  const lower = sent.toLocaleLowerCase()
  const member = members.find((m) => m.email.toLocaleLowerCase() === lower)
  const invited = invites.some((i) => i.email.toLocaleLowerCase() === lower)
  const who = member && memberName(member)
  const error = !touched
    ? undefined
    : !EMAIL.test(sent)
      ? t`Enter an e-mail address such as name@company.com.`
      : member
        ? t`This address already belongs to a member: ${who}.`
        : invited
          ? t`This address already has an invite; resend it from the Invites tab.`
          : undefined
  return (
    <LinkForm
      title={<Trans>Invite a teammate</Trans>}
      submit={<Trans>Send invite</Trans>}
      start={
        <Link to="/settings/roles" className="text-[13px] font-medium text-link hover:underline">
          <Trans>What can the roles do?</Trans>
        </Link>
      }
      busy={send.isPending}
      ready={EMAIL.test(sent) && !member && !invited}
      error={send.error}
      onSubmit={() => send.mutate({ email: sent, role, locale }, { onSuccess: onClose })}
      onClose={onClose}
    >
      <TextField
        id="invite-email"
        label={<Trans>E-mail</Trans>}
        hint={<Trans>The invite link is valid for 7 days.</Trans>}
        type="email"
        autoComplete="off"
        placeholder={t`teammate@company.com`}
        autoFocus
        error={error}
        value={email}
        onBlur={() => setTouched(!!sent)}
        onChange={setEmail}
      />
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium">
          <Trans>Role</Trans>
        </span>
        <RadioList<Role>
          id="invite-role"
          label={t`Role`}
          value={role}
          onChange={setRole}
          options={ROLES.toReversed().map((r) => ({
            value: r,
            title: text.role[r],
            hint: r === "owner" && !isOwner ? t`Only an owner can invite an owner.` : hint[r],
            disabled: r === "owner" && !isOwner,
          }))}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="invite-locale" className="text-[13px] font-medium">
          <Trans>Language of the invite</Trans>
        </label>
        <div className="max-w-[400px]">
          <PickSelect
            id="invite-locale"
            value={locale}
            options={Object.entries(locales) as [Locale, string][]}
            onChange={(v) => setLocale(v as Locale)}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          <Trans>The invite e-mail and the panel use this language.</Trans>
        </p>
      </div>
    </LinkForm>
  )
}

function InviteRow({ invite }: { invite: Invite }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const { workspaceId: ws } = useSession()
  const members = useMembers().data ?? []
  const send = useSendInvite()
  const withdraw = useChange(
    () => unwrap(api.DELETE("/v1/invites/{inviteId}", { params: { path: { inviteId: invite.id } } })),
    keys.invites(ws)
  )
  const now = useNow(60_000)
  const expired = new Date(invite.expires_at).getTime() < now
  const by = members.find((m) => m.id === invite.invited_by)
  const email = invite.email
  const ends = formatDate(invite.expires_at, i18n.locale)
  return (
    <SettingLine
      lead={
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-tint text-brand-ink">
          <MailIcon className="size-4" />
        </span>
      }
      title={<bdi>{email}</bdi>}
      text={[
        text.role[invite.role],
        locales[invite.locale],
        ...(by ? [memberName(by)] : []),
        formatDate(invite.created_at, i18n.locale),
      ].join(" · ")}
      end={
        <>
          {expired ? (
            <Badge variant="destructive">
              <Trans>Expired {ends}</Trans>
            </Badge>
          ) : (
            <span className="text-muted-foreground max-sm:hidden">
              <Trans>Ends {ends}</Trans>
            </span>
          )}
          <Button
            variant="ghost"
            size="sm"
            disabled={send.isPending}
            aria-label={t`Send the invite for ${email} again`}
            onClick={() => send.mutate({ email, role: invite.role, locale: invite.locale })}
          >
            {send.isSuccess ? <Trans>Sent</Trans> : <Trans>Resend</Trans>}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={withdraw.isPending}
            aria-label={t`Withdraw the invite for ${email}`}
            onClick={() => withdraw.mutate()}
          >
            <Trans>Revoke</Trans>
          </Button>
        </>
      }
    />
  )
}

export function InviteButton({ variant }: { variant?: "outline" }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        {!variant && <PlusIcon data-icon="inline-start" />}
        <Trans>Invite</Trans>
      </Button>
      {open && <InviteDialog onClose={() => setOpen(false)} />}
    </>
  )
}

export function InvitesPage() {
  const { t } = useLingui()
  const { membership } = useSession()
  const invites = useInvites()
  const name = membership.workspace.name
  return (
    <SettingsPage
      part="invites"
      title={t`Team`}
      wide
      intro={<Trans>The people who work in {name} and their teams.</Trans>}
      nav={<TeamTabs current="invites" />}
      actions={<InviteButton />}
    >
      <Loaded query={invites}>
        {(rows) => (
          <SettingCard label={t`Pending invites`}>
            {rows.length === 0 ? (
              <ListEmpty
                title={<Trans>No pending invites</Trans>}
                text={<Trans>Invites you send wait here until they are accepted; they expire after 7 days.</Trans>}
                action={<InviteButton variant="outline" />}
              />
            ) : (
              <SearchRows items={rows} text={(i) => i.email} label={t`Search invites`}>
                {(shown) => shown.map((i) => <InviteRow key={i.id} invite={i} />)}
              </SearchRows>
            )}
          </SettingCard>
        )}
      </Loaded>
    </SettingsPage>
  )
}
