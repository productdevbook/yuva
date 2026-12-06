import { Suspense } from "react"
import { Route, Routes } from "react-router"

import { Gate } from "@/app/Gate"
import { page } from "@/app/page"
import { AppFrame } from "@/components/shell/AppFrame"
import { InboxRedirect } from "@/features/inbox/redirects"

const AccountPage = page(() => import("@/features/account/AccountPage"), "AccountPage")
const ConnectPage = page(() => import("@/features/account/ConnectPage"), "ConnectPage")
const ConsentPage = page(() => import("@/features/oauth/ConsentPage"), "ConsentPage")
const DesignerPage = page(() => import("@/features/designs/designer/DesignerPage"), "default")
const GalleryPage = page(() => import("@/features/designs/GalleryPage"), "default")
const InboxPage = page(() => import("@/features/inbox/InboxPage"), "InboxPage")
const MailFiltersPage = page(() => import("@/features/mail/MailFiltersPage"), "MailFiltersPage")
const NewWorkspacePage = page(() => import("@/features/auth/CreateWorkspace"), "NewWorkspacePage")
const SharePage = page(() => import("@/features/analytics/SharePage"), "default")
const SignInPage = page(() => import("@/features/auth/SignInPage"), "SignInPage")
const PlaceRoutes = page(() => import("@/app/placeRoutes"), "PlaceRoutes")
const SetupRoutes = page(() => import("@/app/setupRoutes"), "SetupRoutes")

function Loading() {
  return <div className="flex-1 bg-background" data-testid="route-loading" />
}

export function AppRoutes() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="sign-in" element={<SignInPage />} />
        <Route path="oauth/consent" element={<ConsentPage />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="account/connect" element={<ConnectPage />} />
        <Route path="share/:token/*" element={<SharePage />} />
        <Route element={<Gate />}>
          <Route path="workspaces/new" element={<NewWorkspacePage />} />
          <Route path="setup/*" element={<SetupRoutes />} />
          <Route path="broadcasts/designs/:designId" element={<DesignerPage />} />
          <Route element={<AppFrame />}>
            <Route index element={<InboxRedirect />} />
            <Route path="inbox" element={<InboxPage />} />
            <Route path="inbox/:conversationId" element={<InboxPage />} />
            <Route path="conversations" element={<InboxRedirect />} />
            <Route path="conversations/:conversationId" element={<InboxRedirect />} />
            <Route path="mail/:box/filters" element={<MailFiltersPage />} />
            <Route path="mail/:box?/:folder?/:conversationId?" element={<InboxRedirect from="mail" />} />
            <Route path="mentions" element={<InboxRedirect from="mentions" />} />
            <Route path="assistants" element={<InboxRedirect from="assistants" />} />
            <Route path="feedback" element={<InboxRedirect from="feedback" />} />
            <Route path="feedback/:conversationId" element={<InboxRedirect from="feedback" />} />
            <Route path="broadcasts/designs/new" element={<GalleryPage />} />
            <Route path="*" element={<PlaceRoutes />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  )
}
