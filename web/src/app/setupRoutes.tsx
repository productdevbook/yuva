import { Navigate, Route, Routes } from "react-router"

import { page } from "@/app/page"

const AnalyticsSetup = page(() => import("@/features/analytics/NewProperty"), "default")
const ApiKeyAccessStep = page(() => import("@/features/settings/api-keys/ApiKeyWizard"), "ApiKeyAccessStep")
const ApiKeyDoneStep = page(() => import("@/features/settings/api-keys/ApiKeyWizard"), "ApiKeyDoneStep")
const ApiKeyNameStep = page(() => import("@/features/settings/api-keys/ApiKeyWizard"), "ApiKeyNameStep")
const ApiKeyReviewStep = page(() => import("@/features/settings/api-keys/ApiKeyWizard"), "ApiKeyReviewStep")
const NewsletterRulesStep = page(() => import("@/features/setup/NewsletterStep"), "NewsletterRulesStep")
const NewsletterSenderStep = page(() => import("@/features/setup/NewsletterStep"), "NewsletterSenderStep")
const SetupPage = page(() => import("@/features/setup/SetupPage"), "SetupPage")
const WebhookDoneStep = page(() => import("@/features/settings/webhooks/WebhookWizard"), "WebhookDoneStep")
const WebhookEndpointStep = page(() => import("@/features/settings/webhooks/WebhookWizard"), "WebhookEndpointStep")
const WebhookEventsStep = page(() => import("@/features/settings/webhooks/WebhookWizard"), "WebhookEventsStep")

export function SetupRoutes() {
  return (
    <Routes>
      <Route index element={<SetupPage flow="hub" />} />
      <Route path="mail" element={<SetupPage flow="mail" />} />
      <Route path="new" element={<SetupPage flow="new" />} />
      <Route path="new/pick" element={<SetupPage flow="pick" />} />
      <Route path="new/add/email/replies" element={<SetupPage flow="replies" />} />
      <Route path="new/add/:kind" element={<SetupPage flow="add" />} />
      <Route path="new/:kind" element={<SetupPage flow="new" />} />
      <Route path="start/:kind" element={<SetupPage flow="start" />} />
      <Route path="webhook" element={<WebhookEndpointStep />} />
      <Route path="webhook/events" element={<WebhookEventsStep />} />
      <Route path="webhook/done" element={<WebhookDoneStep />} />
      <Route path="api-key" element={<ApiKeyNameStep />} />
      <Route path="api-key/access" element={<ApiKeyAccessStep />} />
      <Route path="api-key/review" element={<ApiKeyReviewStep />} />
      <Route path="api-key/done" element={<ApiKeyDoneStep />} />
      <Route path="newsletter" element={<SetupPage flow="newsletter" />} />
      <Route path="newsletter/sender" element={<NewsletterSenderStep />} />
      <Route path="newsletter/rules" element={<NewsletterRulesStep />} />
      <Route path="newsletter/:listId" element={<SetupPage flow="newsletter" />} />
      {["analytics", "analytics/:propertyId"].map((path) => (
        <Route key={path} path={path} element={<AnalyticsSetup />} />
      ))}
      <Route path=":inboxId" element={<SetupPage />} />
      <Route path=":inboxId/add/email/replies" element={<SetupPage flow="replies" />} />
      <Route path=":inboxId/add/:kind" element={<SetupPage />} />
      <Route path=":inboxId/:channelId" element={<SetupPage />} />
      <Route path=":inboxId/:channelId/wait" element={<SetupPage flow="wait" />} />
      <Route path=":inboxId/:channelId/test" element={<SetupPage flow="test" />} />
      <Route path=":inboxId/:channelId/done" element={<SetupPage flow="done" />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
