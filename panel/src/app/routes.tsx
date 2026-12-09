import { Suspense, type ComponentType } from "react"
import { Navigate, Route, Routes, useLocation } from "react-router"

import { Gate } from "@/app/Gate"
import { InboxRedirect, opensInbox } from "@/features/inbox/redirects"
import { lazy } from "@/lib/lazy"

function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(() => load().then((m) => ({ default: m[name] })))
}

const AccountPage = page(() => import("@/features/account/AccountPage"), "AccountPage")
const AnalyticsPage = page(() => import("@/features/analytics/AnalyticsPage"), "AnalyticsPage")
const AppShell = page(() => import("@/app/AppShell"), "AppShell")
const ArticlePage = page(() => import("@/features/help/ArticlePage"), "ArticlePage")
const BoardPage = page(() => import("@/features/roadmap/BoardPage"), "BoardPage")
const BroadcastRoute = page(() => import("@/features/broadcasts/BroadcastRoute"), "BroadcastRoute")
const BroadcastsPage = page(() => import("@/features/broadcasts/BroadcastsPage"), "BroadcastsPage")
const ConnectPage = page(() => import("@/features/account/ConnectPage"), "ConnectPage")
const ConsentPage = page(() => import("@/features/oauth/ConsentPage"), "ConsentPage")
const ContactImportPage = page(() => import("@/features/contact/ContactImportPage"), "ContactImportPage")
const ContactMergePage = page(() => import("@/features/contact/merge/ContactMergePage"), "ContactMergePage")
const ContactPage = page(() => import("@/features/contact/ContactPage"), "ContactPage")
const ContactsPage = page(() => import("@/features/contact/ContactsPage"), "ContactsPage")
const DeliverabilityPage = page(() => import("@/features/broadcasts/sending/DeliverabilityPage"), "DeliverabilityPage")
const DesignerPage = page(() => import("@/features/designs/designer/DesignerPage"), "DesignerPage")
const DesignsPage = page(() => import("@/features/designs/DesignsPage"), "DesignsPage")
const DiscussionPage = page(() => import("@/features/docs/DiscussionPage"), "DiscussionPage")
const DocPage = page(() => import("@/features/docs/DocPage"), "DocPage")
const DocsPage = page(() => import("@/features/docs/DocsPage"), "DocsPage")
const EntryPage = page(() => import("@/features/changelog/EntryPage"), "EntryPage")
const GalleryPage = page(() => import("@/features/designs/GalleryPage"), "GalleryPage")
const HelpPage = page(() => import("@/features/help/HelpPage"), "HelpPage")
const IdeaPage = page(() => import("@/features/roadmap/IdeaPage"), "IdeaPage")
const InboxPage = page(() => import("@/features/inbox/InboxPage"), "InboxPage")
const IncidentPage = page(() => import("@/features/status/IncidentPage"), "IncidentPage")
const ListPage = page(() => import("@/features/broadcasts/lists/ListPage"), "ListPage")
const ListsPage = page(() => import("@/features/broadcasts/lists/ListsPage"), "ListsPage")
const MailFiltersPage = page(() => import("@/features/settings/rules/MailFiltersPage"), "MailFiltersPage")
const MigrationRoutes = page(() => import("@/app/settingsRoutes"), "MigrationRoutes")
const MonitorPage = page(() => import("@/features/status/MonitorPage"), "MonitorPage")
const NewWorkspacePage = page(() => import("@/features/auth/CreateWorkspace"), "NewWorkspacePage")
const OldBoard = page(() => import("@/features/public/OldPages"), "OldBoard")
const OldCenter = page(() => import("@/features/public/OldPages"), "OldCenter")
const OldChangelog = page(() => import("@/features/public/OldPages"), "OldChangelog")
const OldChangelogs = page(() => import("@/features/public/OldPages"), "OldChangelogs")
const OldDocs = page(() => import("@/features/public/OldPages"), "OldDocs")
const OldIdea = page(() => import("@/features/public/OldPages"), "OldIdea")
const OldIncident = page(() => import("@/features/public/OldPages"), "OldIncident")
const OldMonitor = page(() => import("@/features/public/OldPages"), "OldMonitor")
const OldStatusList = page(() => import("@/features/public/OldPages"), "OldStatusList")
const OldStatusPage = page(() => import("@/features/public/OldPages"), "OldStatusPage")
const OverviewPage = page(() => import("@/features/overview/OverviewPage"), "OverviewPage")
const ProductPage = page(() => import("@/features/product/ProductPage"), "ProductPage")
const SettingsRoutes = page(() => import("@/app/settingsRoutes"), "SettingsRoutes")
const SetupRoutes = page(() => import("@/features/setup/SetupRoutes"), "SetupRoutes")
const SharePage = page(() => import("@/features/analytics/SharePage"), "SharePage")
const SignInPage = page(() => import("@/features/auth/SignInPage"), "SignInPage")
const StatusPage = page(() => import("@/features/status/StatusPage"), "StatusPage")
const SummaryPage = page(() => import("@/features/reports/SummaryPage"), "SummaryPage")
const PublicSummaryPage = page(() => import("@/features/public/SummaryPage"), "SummaryPage")
const SupportPage = page(() => import("@/features/reports/SupportPage"), "SupportPage")
const TeamRoutes = page(() => import("@/app/settingsRoutes"), "TeamRoutes")
const SendersPage = page(() => import("@/features/broadcasts/sending/SendersPage"), "SendersPage")
const TriggeredListPage = page(() => import("@/features/broadcasts/TriggeredListPage"), "TriggeredListPage")
const UpdatesPage = page(() => import("@/features/changelog/UpdatesPage"), "UpdatesPage")
const NotificationsPage = page(() => import("@/features/notifications/NotificationsPage"), "NotificationsPage")

function Start() {
  return opensInbox(useLocation().search) ? <InboxRedirect /> : <OverviewPage />
}

export function AppRoutes() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="sign-in" element={<SignInPage />} />
        <Route path="oauth/consent" element={<ConsentPage />} />
        <Route path="account/*" element={<AccountPage />} />
        <Route path="account/connect" element={<ConnectPage />} />
        <Route path="share/:token/*" element={<SharePage />} />
        <Route element={<Gate />}>
          <Route path="workspaces/new" element={<NewWorkspacePage />} />
          <Route path="setup/*" element={<SetupRoutes />} />
          <Route element={<AppShell />}>
            <Route index element={<Start />} />
            <Route path="inbox/:conversationId?" element={<InboxPage />} />
            <Route path="conversations/:conversationId?" element={<InboxRedirect />} />
            <Route path="mail/:box/filters" element={<MailFiltersPage />} />
            <Route path="mail/:box?/:folder?/:conversationId?" element={<InboxRedirect from="mail" />} />
            <Route path="mentions" element={<InboxRedirect from="mentions" />} />
            <Route path="assistants" element={<InboxRedirect from="assistants" />} />
            <Route path="feedback/:conversationId?" element={<InboxRedirect from="feedback" />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="contacts" element={<ContactsPage />} />
            <Route path="contacts/import" element={<ContactImportPage />} />
            <Route path="contacts/:contactId" element={<ContactPage />} />
            <Route path="contacts/:contactId/merge/:otherId" element={<ContactMergePage />} />
            <Route path="products/:productId" element={<ProductPage />} />
            <Route path="broadcasts" element={<BroadcastsPage />} />
            <Route path="broadcasts/triggered" element={<TriggeredListPage />} />
            <Route path="broadcasts/lists" element={<ListsPage />} />
            <Route path="broadcasts/lists/:listId" element={<ListPage />} />
            <Route path="broadcasts/deliverability" element={<DeliverabilityPage />} />
            <Route path="broadcasts/senders" element={<SendersPage />} />
            <Route path="broadcasts/designs" element={<DesignsPage />} />
            <Route path="broadcasts/designs/new" element={<GalleryPage />} />
            <Route path="broadcasts/designs/:designId" element={<DesignerPage />} />
            <Route path="broadcasts/:broadcastId" element={<BroadcastRoute />} />
            <Route path="insights" element={<SummaryPage />} />
            <Route path="analytics/*" element={<AnalyticsPage />} />
            <Route path="reports/*" element={<SupportPage />} />
            <Route path="public" element={<PublicSummaryPage />} />
            <Route path="knowledge" element={<HelpPage />} />
            <Route path="knowledge/:centerId" element={<OldCenter />} />
            <Route path="knowledge/:centerId/articles/:articleId" element={<ArticlePage />} />
            <Route path="updates" element={<UpdatesPage />} />
            <Route path="updates/changelogs" element={<OldChangelogs />} />
            <Route path="updates/:changelogId" element={<OldChangelog />} />
            <Route path="updates/:changelogId/entries/:entryId" element={<EntryPage />} />
            <Route path="board" element={<BoardPage />} />
            <Route path="board/ideas/:ideaId" element={<IdeaPage />} />
            <Route path="board/:boardId" element={<OldBoard />} />
            <Route path="board/:boardId/ideas/:ideaId" element={<OldIdea />} />
            <Route path="status" element={<StatusPage />} />
            <Route path="status/incidents/:pageId/:incidentId" element={<IncidentPage />} />
            <Route path="status/monitors/:pageId/:monitorId" element={<MonitorPage />} />
            <Route path="status-pages/:pageId" element={<OldStatusPage />} />
            <Route path="status-pages/:pageId/monitors" element={<OldStatusPage />} />
            <Route path="status-pages/:pageId/incidents/:incidentId" element={<OldIncident />} />
            <Route path="incidents" element={<OldStatusList />} />
            <Route path="incidents/:pageId/:incidentId" element={<OldIncident />} />
            <Route path="monitors" element={<OldStatusList />} />
            <Route path="monitors/:monitorId" element={<OldMonitor />} />
            <Route path="docs" element={<DocsPage />} />
            <Route path="docs/page" element={<DocPage />} />
            <Route path="docs/overview" element={<OldDocs />} />
            <Route path="docs/discussions" element={<OldDocs />} />
            <Route path="docs/discussions/queue" element={<OldDocs />} />
            <Route path="docs/discussions/:discussionId" element={<DiscussionPage />} />
            <Route path="settings/*" element={<SettingsRoutes />} />
            <Route path="team/*" element={<TeamRoutes />} />
            <Route path="migrations/*" element={<MigrationRoutes />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  )
}
