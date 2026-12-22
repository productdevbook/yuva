import { Trans, useLingui } from "@lingui/react/macro"

import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import { useSession } from "@/lib/session"

export function Notifications() {
  const { t } = useLingui()
  const { c, changes } = useCurrent()
  const mine = c.assignee_id === useSession().membership.member_id
  return (
    <Section
      title={<Trans>Notifications</Trans>}
      edit={{ label: t`Notification settings`, to: "/settings/notifications" }}
    >
      <p className="text-muted-foreground">
        {mine ? (
          <Trans>You are notified of every reply here because it is assigned to you.</Trans>
        ) : changes.following ? (
          <Trans>You are notified here of messages, replies and notes because you follow this conversation.</Trans>
        ) : (
          <Trans>You are notified here when someone mentions you or assigns it to you.</Trans>
        )}
      </p>
    </Section>
  )
}
