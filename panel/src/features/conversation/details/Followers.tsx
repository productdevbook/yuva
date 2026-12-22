import { Trans, useLingui } from "@lingui/react/macro"

import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import { useSession } from "@/lib/session"
import { memberName, useMemberMap } from "@/lib/workspace"

export function Followers() {
  const { t } = useLingui()
  const { c } = useCurrent()
  const me = useSession().membership.member_id
  const members = useMemberMap()
  const followers = c.follower_ids.flatMap((id) => {
    const m = members.get(id)
    return id === me ? [{ id, name: t`You` }] : m ? [{ id, name: memberName(m) }] : []
  })
  return (
    <Section title={<Trans>Followers</Trans>}>
      {c.follower_ids.length === 0 ? (
        <p className="text-muted-foreground">
          <Trans>Nobody follows this conversation</Trans>
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {followers.map((f) => (
            <li key={f.id} className="truncate" dir="auto">
              {f.name}
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
