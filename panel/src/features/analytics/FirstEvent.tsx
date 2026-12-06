import { Trans, useLingui } from "@lingui/react/macro"
import { CircleCheckIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Spinner } from "@/components/ui/spinner"
import { useProperty, useWaitForFirstEvent } from "@/features/analytics/queries"
import { formatDateTime } from "@/lib/format"

export function FirstEvent({ propertyId }: { propertyId: string }) {
  const { i18n } = useLingui()
  const known = useProperty(propertyId).data?.first_event_at
  const wait = useWaitForFirstEvent(propertyId, !known)
  const first = known ?? wait.data?.first_event_at
  if (!first)
    return (
      <Alert>
        <Spinner />
        <AlertTitle>
          <Trans>Waiting for the first event</Trans>
        </AlertTitle>
        <AlertDescription>
          <Trans>
            Open a page of your site with the snippet in place. Browsers with Do Not Track or Global Privacy Control
            send nothing, so use another one to test.
          </Trans>
        </AlertDescription>
      </Alert>
    )
  const at = formatDateTime(first, i18n.locale)
  return (
    <Alert>
      <CircleCheckIcon className="text-good" />
      <AlertTitle>
        <Trans>The first event arrived at {at}.</Trans>
      </AlertTitle>
      <AlertAction>
        <LinkButton variant="outline" size="xs" to={`/analytics/${propertyId}/realtime`}>
          <Trans>Watch it live</Trans>
        </LinkButton>
      </AlertAction>
    </Alert>
  )
}
