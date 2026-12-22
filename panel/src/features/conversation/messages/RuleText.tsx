import { Trans, useLingui } from "@lingui/react/macro"

import type { AutomationActionType } from "@/lib/api"

function useActionText(): Record<AutomationActionType, string> {
  const { t } = useLingui()
  return {
    add_labels: t`Add labels`,
    remove_labels: t`Remove labels`,
    assign_member: t`Assign to a member`,
    assign_team: t`Assign to a team`,
    assign_pool: t`Hand to automatic assignment`,
    unassign: t`Remove the assignee`,
    set_priority: t`Set the priority`,
    set_status: t`Set the status`,
    snooze: t`Snooze`,
    add_note: t`Add an internal note`,
    send_reply: t`Reply with a canned reply`,
    send_webhook: t`Send to a webhook endpoint`,
    star: t`Star`,
    archive: t`Archive`,
    trash: t`Move to the Trash`,
    forward_to_member: t`Notify a member`,
    add_contact_tags: t`Add people tags`,
    remove_contact_tags: t`Remove people tags`,
  }
}

export function RuleText({ rule, types }: { rule: string; types: AutomationActionType[] }) {
  const action = useActionText()
  const done = types.map((type) => action[type]).join(", ")
  return (
    <Trans>
      Rule {rule} ran: {done}
    </Trans>
  )
}
