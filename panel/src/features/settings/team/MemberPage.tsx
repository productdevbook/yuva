import { Trans, useLingui } from "@lingui/react/macro"
import { useQueries } from "@tanstack/react-query"
import { useState } from "react"
import { useNavigate, useParams } from "react-router"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { LinkButton } from "@/components/LinkButton"
import { SelectList } from "@/components/SelectList"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { useConversations, useStats } from "@/features/inbox/queries"
import { PickField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { MemberAddresses } from "@/features/settings/team/MemberAddresses"
import { RemoveMember } from "@/features/settings/team/RemoveMember"
import { useMemberStatus, useRoleHint } from "@/features/settings/team/useMemberStatus"
import { api, unwrap, type Member, type Role } from "@/lib/api"
import { ROLES, useEnumText } from "@/lib/enums"
import { formatRelative } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useInboxes, useMembers } from "@/lib/workspace"

function useMemberInboxes(m: Member) {
  const { workspaceId: ws } = useSession()
  const inboxes = useInboxes().data ?? []
  const agent = m.role === "agent"
  const granted = useQueries({
    queries: inboxes.map((inbox) => ({
      queryKey: keys.inboxMembers(ws, inbox.id),
      queryFn: () =>
        unwrap(api.GET("/v1/inboxes/{inboxId}/members", { params: { path: { inboxId: inbox.id } } })).then(
          (r) => r.items
        ),
      staleTime: 60_000,
      enabled: agent,
    })),
  })
  return inboxes.filter((_, i) => !agent || granted[i]?.data?.some((g) => g.id === m.id)).map((i) => i.name)
}

function RolePart({ m }: { m: Member }) {
  const { t } = useLingui()
  const text = useEnumText()
  const hint = useRoleHint()
  const { workspaceId: ws, isOwner, membership } = useSession()
  const set = useChange(
    (role: Role) =>
      unwrap(api.PATCH("/v1/members/{memberId}", { params: { path: { memberId: m.id } }, body: { role } })),
    keys.members(ws)
  )
  const you = m.id === membership.member_id
  const ownersOnly = m.role === "owner" && !isOwner
  return (
    <>
      <PickField<Role>
        id="role"
        label={<Trans>Role</Trans>}
        hint={
          you
            ? t`You cannot change your own role.`
            : ownersOnly
              ? t`Only an owner can change an owner's role.`
              : hint[m.role]
        }
        value={m.role}
        options={ROLES.filter((r) => isOwner || r !== "owner" || m.role === "owner").map((r) => [r, text.role[r]])}
        disabled={you || ownersOnly || set.isPending}
        onChange={set.mutate}
      />
      <ErrorAlert error={set.error} />
    </>
  )
}

function Assigned({ m }: { m: Member }) {
  const { t, i18n } = useLingui()
  const navigate = useNavigate()
  const open = useConversations({ assignee: m.id, status: ["open"], purpose: "support" })
  const items = open.data?.pages.flatMap((p) => p.items) ?? []
  if (open.data && items.length === 0) return null
  return (
    <SettingsPart title={<Trans>Open conversations assigned</Trans>}>
      <Loaded query={open}>
        {() => (
          <SelectList
            label={t`Open conversations assigned`}
            onOpen={(id) => void navigate(`/inbox/${id}`)}
            rows={items.map((c) => ({
              id: c.id,
              name: c.subject || c.last_message?.text || t`No subject`,
              text: c.contact.name || c.contact.email,
              end: (
                <span className="shrink-0 text-muted-foreground">
                  {formatRelative(c.last_activity_at, i18n.locale)}
                </span>
              ),
            }))}
          />
        )}
      </Loaded>
      {open.hasNextPage && (
        <Button
          variant="outline"
          className="self-start"
          disabled={open.isFetchingNextPage}
          onClick={() => void open.fetchNextPage()}
        >
          <Trans>Load more</Trans>
        </Button>
      )}
    </SettingsPart>
  )
}

function MemberDetail({ m }: { m: Member }) {
  const { t } = useLingui()
  const text = useEnumText()
  const { canManage } = useSession()
  const status = useMemberStatus()(m)
  const today = useStats("").data?.members.find((x) => x.member_id === m.id)
  const inboxes = useMemberInboxes(m)
  const [removing, setRemoving] = useState(false)
  const you = useSession().membership.member_id === m.id
  return (
    <>
      <Facts
        rows={[
          [t`E-mail`, <bdi key="email">{m.email}</bdi>],
          ...(m.title ? [[t`Job title`, m.title] as [string, string]] : []),
          ...(canManage ? [] : [[t`Role`, text.role[m.role]] as [string, string]]),
          [t`Status`, status.text],
          [t`Replies today`, today?.replies ?? 0],
          [t`Closed today`, today?.closed ?? 0],
          [t`Products`, inboxes.join(", ") || "–"],
        ]}
      />
      {status.conversationId && !you && (
        <LinkButton to={`/inbox/${status.conversationId}`} variant="outline" className="self-start">
          <Trans>Open what they see</Trans>
        </LinkButton>
      )}
      {canManage && <RolePart m={m} />}
      <Assigned m={m} />
      {canManage && <MemberAddresses member={m} />}
      {canManage && (
        <SettingsPart
          title={<Trans>Remove from the workspace</Trans>}
          text={
            you
              ? t`You cannot remove yourself.`
              : m.role === "owner"
                ? t`An owner cannot be removed. Change their role first.`
                : t`Their conversations stay; they lose access at once.`
          }
        >
          {!you && m.role !== "owner" && (
            <Button variant="destructive" className="self-start" onClick={() => setRemoving(true)}>
              <Trans>Remove</Trans>
            </Button>
          )}
        </SettingsPart>
      )}
      {removing && <RemoveMember member={m} onClose={() => setRemoving(false)} />}
    </>
  )
}

export function MemberPage() {
  const { memberId } = useParams()
  const members = useMembers()
  const m = members.data?.find((x) => x.id === memberId)
  return (
    <SettingsPage
      part="members"
      back={{ label: <Trans>Members</Trans>, to: "/team" }}
      title={m ? m.name || m.email : <Trans>Member</Trans>}
    >
      <Loaded query={members}>
        {() =>
          m ? (
            <MemberDetail key={m.id} m={m} />
          ) : (
            <EmptyPage title={<Trans>This member is not in the workspace any more.</Trans>} />
          )
        }
      </Loaded>
    </SettingsPage>
  )
}
