import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SelectList } from "@/components/SelectList"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { LinkForm } from "@/features/linking/LinkForm"
import { PickField, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useRoleHint } from "@/features/settings/team/useMemberStatus"
import { useAddress } from "@/hooks/use-address"
import { useNow } from "@/hooks/use-now"
import { locales } from "@/i18n"
import { api, unwrap, type Invite, type Locale, type Role } from "@/lib/api"
import { ROLES, useEnumText } from "@/lib/enums"
import { formatDate } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

function useSendInvite() {
  const { workspaceId: ws } = useSession()
  return useChange(
    (body: { email: string; role: Role; locale: Locale }) => unwrap(api.POST("/v1/invites", { body })),
    keys.invites(ws)
  )
}

function InviteDialog({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const hint = useRoleHint()
  const { isOwner } = useSession()
  const [email, setEmail] = useState("")
  const [role, setRole] = useState<Role>("agent")
  const [locale, setLocale] = useState<Locale>(i18n.locale in locales ? (i18n.locale as Locale) : "en")
  const send = useSendInvite()
  const sent = email.trim()
  return (
    <LinkForm
      title={<Trans>Invite a teammate</Trans>}
      description={<Trans>We send a sign-in link that is valid for 7 days.</Trans>}
      submit={<Trans>Send invite</Trans>}
      busy={send.isPending}
      ready={!!sent}
      error={send.error}
      onSubmit={() =>
        send.mutate(
          { email: sent, role, locale },
          {
            onSuccess: () => {
              toast(t`Invite sent to ${sent}.`)
              onClose()
            },
          }
        )
      }
      onClose={onClose}
    >
      <TextField
        id="invite-email"
        label={<Trans>E-mail address</Trans>}
        type="email"
        required
        autoFocus
        placeholder={t`teammate@company.com`}
        value={email}
        onChange={setEmail}
      />
      <PickField<Role>
        id="invite-role"
        label={<Trans>Role</Trans>}
        hint={hint[role]}
        value={role}
        options={ROLES.filter((r) => isOwner || r !== "owner").map((r) => [r, text.role[r]])}
        onChange={setRole}
      />
      <PickField<Locale>
        id="invite-locale"
        label={<Trans>Language of the invite</Trans>}
        value={locale}
        options={Object.entries(locales) as [Locale, string][]}
        onChange={setLocale}
      />
    </LinkForm>
  )
}

function State({ invite }: { invite: Invite }) {
  const { i18n } = useLingui()
  const expires = formatDate(invite.expires_at, i18n.locale)
  return new Date(invite.expires_at).getTime() < useNow(60_000) ? (
    <Badge variant="outline" className="text-late">
      <Trans>Expired</Trans>
    </Badge>
  ) : (
    <span className="shrink-0 text-muted-foreground">
      <Trans>Expires {expires}</Trans>
    </span>
  )
}

export function InvitesPage() {
  const { t } = useLingui()
  const text = useEnumText()
  const { workspaceId: ws, canManage } = useSession()
  const { params, set } = useAddress()
  const invites = useQuery({
    queryKey: keys.invites(ws),
    queryFn: () => unwrap(api.GET("/v1/invites")).then((r) => r.items),
    enabled: canManage,
  })
  const send = useSendInvite()
  const withdraw = useChange(
    (inviteId: string) => unwrap(api.DELETE("/v1/invites/{inviteId}", { params: { path: { inviteId } } })),
    keys.invites(ws)
  )
  const add = (
    <Button onClick={() => set({ new: "1" })}>
      <Trans>Invite a teammate</Trans>
    </Button>
  )
  return (
    <SettingsPage part="invites" list actions={!!invites.data?.length && add}>
      <Loaded query={invites} empty={<Trans>No pending invites.</Trans>} action={add}>
        {(rows) => (
          <SelectList
            label={t`Invites`}
            rows={rows.map((i) => {
              const email = i.email
              return {
                id: i.id,
                name: email,
                text: [text.role[i.role], locales[i.locale]].join(" · "),
                end: (
                  <>
                    <State invite={i} />
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={send.isPending}
                      aria-label={t`Send the invite for ${email} again`}
                      onClick={() =>
                        send.mutate(
                          { email, role: i.role, locale: i.locale },
                          { onSuccess: () => toast(t`Invite sent to ${email}.`) }
                        )
                      }
                    >
                      <Trans>Resend</Trans>
                    </Button>
                  </>
                ),
              }
            })}
            remove={{
              description: <Trans>The links in their e-mails stop working.</Trans>,
              run: withdraw.mutateAsync,
            }}
          />
        )}
      </Loaded>
      <ErrorAlert error={send.error} />
      {canManage && params.has("new") && <InviteDialog onClose={() => set({ new: "" })} />}
    </SettingsPage>
  )
}
