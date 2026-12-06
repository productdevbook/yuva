import { Trans } from "@lingui/react/macro"

import { useRules } from "@/features/settings/rules/useRules"
import { SettingsPage } from "@/features/settings/SettingsPage"

export function RulesPage() {
  const { list, add } = useRules({})
  return (
    <SettingsPage part="automation" list actions={add}>
      <p className="text-sm text-muted-foreground">
        <Trans>
          Rules run in the order of this list, each at most once per trigger, and what a rule changes never starts
          another rule.
        </Trans>
      </p>
      {list}
    </SettingsPage>
  )
}
