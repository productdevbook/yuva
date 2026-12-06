import { Trans } from "@lingui/react/macro"

import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useErrorText } from "@/lib/errors"

export function ErrorAlert({
  error,
  designed,
  onRetry,
  className,
}: {
  error: unknown
  designed?: boolean
  onRetry?: () => void
  className?: string
}) {
  const text = useErrorText()
  if (!error) return null
  return (
    <Alert variant="destructive" role="alert" className={className}>
      <AlertDescription>{typeof error === "string" ? error : text(error, designed)}</AlertDescription>
      {onRetry && (
        <AlertAction>
          <Button variant="outline" size="xs" onClick={() => onRetry()}>
            <Trans>Try again</Trans>
          </Button>
        </AlertAction>
      )}
    </Alert>
  )
}
