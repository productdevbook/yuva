import { Trans } from "@lingui/react/macro"
import { Navigate, Route, Routes, useLocation, useParams } from "react-router"

import { ListError } from "@/components/ListError"
import { Page } from "@/components/Page"
import { RowSkeletons } from "@/components/RowSkeletons"
import { useHome } from "@/features/overview/queries"
import { SetupSteps } from "@/features/overview/SetupSteps"
import { AddChannelPage } from "@/features/setup/AddChannelPage"
import { InstallStep } from "@/features/setup/InstallStep"
import { kindOf } from "@/features/setup/kinds"
import { TeamStep } from "@/features/setup/TeamStep"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"

const AppShell = lazy(() => import("@/app/AppShell").then((m) => ({ default: m.AppShell })))

function Hub() {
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

function Add({ fresh }: { fresh?: boolean }) {
  const { inboxId, kind } = useParams()
  return <AddChannelPage inboxId={fresh ? "new" : inboxId} kind={kindOf(kind)} />
}

function ToChannel() {
  const { inboxId, channelId } = useParams()
  const docs = new URLSearchParams(useLocation().search).has("docs") ? "&docs=1" : ""
  return <Navigate to={`/settings/inboxes/${inboxId}/channels/${channelId}?tab=install${docs}`} replace />
}

function ToProperty() {
  return <Navigate to={`/analytics/new/${useParams().propertyId}`} replace />
}

function ToList() {
  const { listId } = useParams()
  const step = listId === "sender" || listId === "rules"
  return <Navigate to={step ? "/broadcasts/lists" : `/broadcasts/lists/${listId}`} replace />
}

function ToWebhooks() {
  const inbox = new URLSearchParams(useLocation().search).get("inbox")
  return <Navigate to={`/settings/webhooks?new=1${inbox ? `&inbox=${inbox}` : ""}`} replace />
}

export function SetupRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Hub />} />
      </Route>
      <Route path="mail" element={<AddChannelPage inboxId="new" mail />} />
      <Route path="new" element={<Add fresh />} />
      <Route path="new/pick" element={<Add fresh />} />
      <Route path="new/:kind" element={<Add fresh />} />
      <Route path="new/add/:kind/*" element={<Add fresh />} />
      <Route path="start/:kind" element={<Add />} />
      <Route path="analytics" element={<Navigate to="/analytics/new" replace />} />
      <Route path="analytics/:propertyId" element={<ToProperty />} />
      <Route path="newsletter" element={<Navigate to="/broadcasts/lists?new=1" replace />} />
      <Route path="newsletter/:listId" element={<ToList />} />
      <Route path="webhook/*" element={<ToWebhooks />} />
      <Route path="api-key/*" element={<Navigate to="/settings/api-keys?new=1" replace />} />
      <Route path=":inboxId" element={<Add />} />
      <Route path=":inboxId/add/:kind/*" element={<Add />} />
      <Route path=":inboxId/:channelId" element={<InstallStep />} />
      <Route path=":inboxId/:channelId/team" element={<TeamStep />} />
      <Route path=":inboxId/:channelId/*" element={<ToChannel />} />
    </Routes>
  )
}
