import { Trans, useLingui } from "@lingui/react/macro"
import { useNavigate } from "react-router"

import { LinkButton } from "@/components/LinkButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { SelectList } from "@/components/SelectList"
import { useCounts, useStats } from "@/features/inbox/queries"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useMemberStatus } from "@/features/settings/team/useMemberStatus"
import { useEnumText } from "@/lib/enums"
import { useSession } from "@/lib/session"
import { useMembers } from "@/lib/workspace"

export function MembersPage() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const text = useEnumText()
  const status = useMemberStatus()
  const { canManage, membership } = useSession()
  const members = useMembers()
  const counts = useCounts().data
  const stats = useStats("").data
  const here = (m: { online: boolean; availability: string }) => m.online && m.availability === "auto"
  const total = members.data?.length ?? 0
  const available = members.data?.filter(here).length ?? 0
  const unassigned = counts?.unassigned ?? 0
  return (
    <SettingsPage
      part="members"
      list
      actions={
        canManage && (
          <LinkButton to="/team/invites?new=1" variant="default">
            <Trans>Invite a teammate</Trans>
          </LinkButton>
        )
      }
    >
      <Loaded query={members}>
        {(rows) => (
          <>
            <p className="text-sm text-muted-foreground">
              <Trans>
                {available} of {total} available now
              </Trans>
              {unassigned > 0 && (
                <>
                  {" · "}
                  <Trans>{unassigned} open, unassigned</Trans>
                </>
              )}
            </p>
            <SelectList
              label={t`Members`}
              onOpen={(id) => void navigate(`/team/${id}`)}
              rows={rows
                .toSorted((a, b) => Number(here(b)) - Number(here(a)))
                .map((m) => {
                  const name = m.name || m.email
                  const open = counts?.assignees.find((a) => a.id === m.id)?.count ?? 0
                  const replies = stats?.members.find((x) => x.member_id === m.id)?.replies ?? 0
                  return {
                    id: m.id,
                    name: m.id === membership.member_id ? t`${name} (you)` : name,
                    text: [text.role[m.role], status(m).text].join(" · "),
                    icon: <PersonAvatar name={name} online={here(m)} />,
                    end: (
                      <span className="shrink-0 text-end text-muted-foreground tabular-nums">
                        <Trans>{open} open</Trans>
                        {" · "}
                        <Trans>{replies} replies today</Trans>
                      </span>
                    ),
                  }
                })}
            />
          </>
        )}
      </Loaded>
    </SettingsPage>
  )
}
