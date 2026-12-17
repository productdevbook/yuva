import { Navigate, useRoute } from "@hamur/adapter-react"

export default function ToWebhooks() {
  const { inboxId } = useRoute("settings-inboxes-inboxId-webhooks").params
  return <Navigate to={`/settings/webhooks?inbox=${inboxId}`} replace />
}
