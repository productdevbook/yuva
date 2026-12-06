import { Trans } from "@lingui/react/macro"

import { useAutomationText } from "@/features/settings/automation/text"
import type { AutomationAction } from "@/lib/api"

export default function RuleLine({ rule, done: types }: { rule: string; done: AutomationAction["type"][] }) {
  const { action } = useAutomationText()
  const done = types.map((type) => action[type]).join(", ")
  return (
    <Trans>
      Rule {rule} ran: {done}
    </Trans>
  )
}
