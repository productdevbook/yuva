import { useLingui } from "@lingui/react/macro"

import { ListTabs } from "@/components/List"
import { useInvites } from "@/features/settings/team/queries"
import { useSession } from "@/lib/session"
import { useMembers, useTeams } from "@/lib/workspace"

export function TeamTabs({ current }: { current: "members" | "teams" | "invites" }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const members = useMembers().data?.length
  const teams = useTeams().data?.length
  const invites = useInvites().data?.length
  return (
    <ListTabs
      label={t`Team`}
      current={current}
      tabs={[
        { key: "members", label: t`Members`, count: members, to: "/team" },
        { key: "teams", label: t`Teams`, count: teams, to: "/team/teams" },
        ...(canManage ? [{ key: "invites", label: t`Invites`, count: invites, to: "/team/invites" }] : []),
      ]}
    />
  )
}
