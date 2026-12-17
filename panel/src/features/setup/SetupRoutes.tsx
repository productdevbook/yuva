import { Trans } from "@lingui/react/macro"
import { Navigate, useRoute } from "@hamur/adapter-react"

import { ListError } from "@/components/ListError"
import { Page } from "@/components/Page"
import { RowSkeletons } from "@/components/RowSkeletons"
import { useHome } from "@/features/overview/queries"
import { SetupSteps } from "@/features/overview/SetupSteps"
import { AddChannelPage } from "@/features/setup/AddChannelPage"
import { kindOf } from "@/features/setup/kinds"
import { useQueryParams } from "@/hooks/use-query"
import { useSession } from "@/lib/session"

export function Hub() {
  const { canManage } = useSession()
  const home = useHome()
  if (!canManage) return <Navigate to="/" replace />
  return (
    <Page title={<Trans>Setup</Trans>}>
      {home.data?.setup ? (
        <SetupSteps steps={home.data.setup.items} />
      ) : home.error ? (
        <ListError error={home.error} onRetry={() => void home.refetch()} />
      ) : (
        <RowSkeletons count={5} />
      )}
    </Page>
  )
}

export function Add({ fresh }: { fresh?: boolean }) {
  const { inboxId, kind } = useRoute().params as { inboxId?: string; kind?: string }
  return <AddChannelPage inboxId={fresh ? "new" : inboxId} kind={kindOf(kind)} />
}

export function ToChannel() {
  const { inboxId, channelId } = useRoute("setup-inboxId-channelId-path").params
  const docs = useQueryParams().has("docs") ? "&docs=1" : ""
  return <Navigate to={`/settings/inboxes/${inboxId}/channels/${channelId}?tab=install${docs}`} replace />
}

export function ToProperty() {
  const { propertyId } = useRoute("setup-analytics-propertyId").params
  return <Navigate to={`/analytics/new/${propertyId}`} replace />
}

export function ToList() {
  const { listId } = useRoute("setup-newsletter-listId").params
  const step = listId === "sender" || listId === "rules"
  return <Navigate to={step ? "/broadcasts/lists" : `/broadcasts/lists/${listId}`} replace />
}

export function ToWebhooks() {
  const inbox = useQueryParams().get("inbox")
  return <Navigate to={`/settings/webhooks?new=1${inbox ? `&inbox=${inbox}` : ""}`} replace />
}
