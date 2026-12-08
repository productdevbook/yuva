import { Trans, useLingui } from "@lingui/react/macro"
import { MailIcon } from "lucide-react"
import { useState } from "react"

import { PickSelect } from "@/components/PickSelect"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, SearchRows, CardPreview, PreviewBox, CardRow, SaveCard } from "@/components/SettingsCard"
import { RadioList } from "@/components/SettingsBlocks"
import { TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useInvites } from "@/features/settings/team/queries"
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

function SendInvite() {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const hint = useRoleHint()
  const { isOwner, membership, me: self } = useSession()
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
          ? t`This address already has an invite; resend it below.`
          : undefined
  const me = self.person.name || self.person.email
  const workspace = membership.workspace.name
  const roleName = text.role[role]
  return (
    <SaveCard
      title={<Trans>Send an invite</Trans>}
      note={<Trans>The link is valid for 7 days.</Trans>}
      submit={<Trans>Send invite</Trans>}
      changed={!!sent}
      ready={EMAIL.test(sent) && !member && !invited}
      saving={send.isPending}
      error={send.error}
      onCancel={sent ? () => (setEmail(""), setTouched(false), send.reset()) : undefined}
      onSave={() =>
        send.mutate(
          { email: sent, role, locale },
          {
            onSuccess: () => {
              setEmail("")
              setTouched(false)
            },
          }
        )
      }
      preview={
        <CardPreview icon={<MailIcon />} label={<Trans>What the invited person sees</Trans>}>
          <PreviewBox>
            <div className="flex max-w-sm flex-col gap-2">
              <p className="text-[13px] font-medium">
                <Trans>You are invited to the {workspace} workspace on Yuva</Trans>
              </p>
              <p className="text-[13px] text-muted-foreground">
                <Trans>
                  {me} invited you to {workspace} on Yuva as {roleName}. Sign in with this e-mail address to accept.
                </Trans>
              </p>
              <span className="self-start rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">
                <Trans>Sign in and accept the invite</Trans>
              </span>
            </div>
          </PreviewBox>
        </CardPreview>
      }
    >
      <TextField
        id="invite-email"
        label={<Trans>E-mail address</Trans>}
        type="email"
        autoComplete="off"
        placeholder={t`teammate@company.com`}
        className="max-w-[400px]"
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
    </SaveCard>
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
    <CardRow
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
            variant="outline"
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
            <Trans>Withdraw</Trans>
          </Button>
        </>
      }
    />
  )
}

export function InvitesPage() {
  const { t } = useLingui()
  const invites = useInvites()
  const count = invites.data?.length ?? 0
  return (
    <SettingsPage
      part="invites"
      intro={
        <Trans>Sends a sign-in link to join the workspace by e-mail; an invite waits here until it is accepted.</Trans>
      }
      meta={count > 0 && <Badge variant="outline">{count}</Badge>}
    >
      <SendInvite />
      <Loaded query={invites}>
        {(rows) =>
          rows.length > 0 && (
            <Card
              title={<Trans>Pending invites</Trans>}
              rows={
                <div role="list" aria-label={t`Pending invites`} className="border-t">
                  <SearchRows items={rows} text={(i) => i.email} label={t`Search invites`}>
                    {(shown) => shown.map((i) => <InviteRow key={i.id} invite={i} />)}
                  </SearchRows>
                </div>
              }
              foot={
                <p>
                  <Trans>
                    A withdrawn invite’s link stops working. An accepted invite leaves this list and the person shows in
                    Members.
                  </Trans>
                </p>
              }
            />
          )
        }
      </Loaded>
    </SettingsPage>
  )
}
