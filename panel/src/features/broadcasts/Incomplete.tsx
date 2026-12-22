import { Trans, useLingui } from "@lingui/react/macro"
import { TriangleAlertIcon } from "lucide-react"

import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useRuleText } from "@/features/broadcasts/Details"
import type { BroadcastAudienceRule } from "@/lib/api"

export function IncompleteNote() {
  return (
    <p className="text-sm text-warn">
      <Trans>Not complete yet. Complete or remove it before you send.</Trans>
    </p>
  )
}

export function IncompleteNotice({ onFix }: { onFix: () => void }) {
  return (
    <Alert role="status">
      <TriangleAlertIcon />
      <AlertDescription>
        <Trans>
          A condition or rule is not complete. Until it is, this cannot be sent, resumed or saved as an audience.
        </Trans>
      </AlertDescription>
      <AlertAction>
        <Button type="button" variant="outline" size="sm" onClick={onFix}>
          <Trans>Fix</Trans>
        </Button>
      </AlertAction>
    </Alert>
  )
}

export function GoneTagNotice({
  inboxId,
  rules,
  gone,
  onFix,
}: {
  inboxId: string
  rules: BroadcastAudienceRule[]
  gone: number[]
  onFix: () => void
}) {
  const { t } = useLingui()
  const ruleText = useRuleText(inboxId, rules)
  return (
    <Alert role="status">
      <TriangleAlertIcon />
      <AlertDescription>
        {gone.map((i) => {
          const rule = i + 1
          return (
            <strong key={i} className="block font-medium wrap-anywhere text-foreground">
              {t`Rule ${rule}`}: {ruleText(rules[i])}
            </strong>
          )
        })}
        <Trans>
          A people tag in this rule was deleted. Until you remove the tag or the rule, the recipients are not saved and
          this cannot be sent, resumed or saved as an audience.
        </Trans>
      </AlertDescription>
      <AlertAction>
        <Button type="button" variant="outline" size="sm" onClick={onFix}>
          <Trans>Fix</Trans>
        </Button>
      </AlertAction>
    </Alert>
  )
}
