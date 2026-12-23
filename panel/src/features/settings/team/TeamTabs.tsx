import { useLingui } from "@lingui/react/macro"

import { PageTabs } from "@/components/PageTabs"
import { useInvites } from "@/features/settings/team/queries"
import { useSession } from "@/lib/session"
import { useMembers, useTeams } from "@/lib/workspace"

function Count({ n }: { n?: number }) {
  const { i18n } = useLingui()
  return n === undefined ? null : <span className="y-bd">{i18n.number(n)}</span>
}

export function TeamTabs({ current }: { current: "members" | "teams" | "invites" }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const members = useMembers().data?.length
  const teams = useTeams().data?.length
  const invites = useInvites().data?.length
  return (
    <PageTabs
      label={t`Team`}
      current={current}
      tabs={[
        { key: "members", label: t`Members`, count: <Count n={members} />, to: "/team" },
        { key: "teams", label: t`Teams`, count: <Count n={teams} />, to: "/team/teams" },
        ...(canManage
          ? [{ key: "invites", label: t`Invites`, count: <Count n={invites} />, to: "/team/invites" }]
          : []),
      ]}
    />
  )
}
