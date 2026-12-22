import { Trans } from "@lingui/react/macro"
import { TriangleAlertIcon } from "lucide-react"

import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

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
