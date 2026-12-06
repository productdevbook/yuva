import { Trans, useLingui } from "@lingui/react/macro"
import { Navigate, useParams } from "react-router"

import { ErrorLine } from "@/components/common"
import { Skeleton } from "@/components/ui/skeleton"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { SaveBarProvider } from "@/components/common/SaveBar"
import { useTab } from "@/features/settings/useTab"
import { AttemptLog } from "@/features/settings/webhooks/AttemptLog"
import { Deliveries } from "@/features/settings/webhooks/Deliveries"
import { EndpointStatus } from "@/features/settings/webhooks/parts"
import { useWebhook } from "@/features/settings/webhooks/queries"
import {
  DisabledBanner,
  EndpointSection,
  EventsSection,
  RemoveSection,
  SecretSection,
  SendingSection,
} from "@/features/settings/webhooks/sections"
import { useSession } from "@/lib/session"

export function WebhookPage() {
  const { t } = useLingui()
  const { webhookId = "" } = useParams()
  const { canManage } = useSession()
  const endpoint = useWebhook(webhookId)
  const { tab, to } = useTab(["settings", "deliveries"] as const, "settings")
  if (!canManage) return <Navigate to="/settings/profile" replace />
  const e = endpoint.data
  return (
    <SettingsPage
      part="webhooks"
      back={{ to: "/settings/webhooks", label: t`Webhooks` }}
      title={
        e ? (
          <span className="font-mono" data-testid="webhook-url">
            {e.url}
          </span>
        ) : (
          <Trans>Webhook endpoint</Trans>
        )
      }
      width={tab === "deliveries" ? "list" : "form"}
      parts={
        e && {
          label: t`Endpoint`,
          current: tab,
          items: [
            { key: "settings", to: to("settings"), label: t`Settings`, testId: "webhook-tab-settings" },
            { key: "deliveries", to: to("deliveries"), label: t`Deliveries`, testId: "webhook-tab-deliveries" },
          ],
        }
      }
      actions={e && <EndpointStatus e={e} />}
    >
      {endpoint.isPending ? (
        <Skeleton className="h-48 w-full" />
      ) : !e ? (
        <ErrorLine error={endpoint.error} />
      ) : (
        <>
          <DisabledBanner e={e} />
          {tab === "settings" ? (
            <SaveBarProvider what={t`Webhook endpoint`}>
              <EndpointSection e={e} />
              <EventsSection e={e} />
              <SendingSection e={e} />
              <SecretSection e={e} />
              <RemoveSection e={e} />
            </SaveBarProvider>
          ) : (
            <>
              <Deliveries endpoint={e} />
              <AttemptLog endpoint={e} />
            </>
          )}
        </>
      )}
    </SettingsPage>
  )
}
