import { Navigate, Route, Routes } from "react-router"

import { page } from "@/app/page"

const AddressesPage = page(() => import("@/features/settings/addresses/AddressesPage"), "AddressesPage")
const AnalyticsRoutes = page(() => import("@/features/analytics/AnalyticsRoutes"), "default")
const ApiKeysPage = page(() => import("@/features/settings/api-keys/ApiKeysPage"), "ApiKeysPage")
const AppearancePage = page(() => import("@/features/settings/appearance/AppearancePage"), "AppearancePage")
const AuditLogPage = page(() => import("@/features/settings/audit/AuditLogPage"), "AuditLogPage")
const AutomationPage = page(() => import("@/features/settings/automation/AutomationPage"), "AutomationPage")
const BroadcastRoute = page(() => import("@/features/broadcasts/BroadcastRoute"), "BroadcastRoute")
const BroadcastsHome = page(() => import("@/features/broadcasts/BroadcastPage"), "BroadcastsHome")
const CannedRepliesPage = page(() => import("@/features/settings/canned/CannedRepliesPage"), "CannedRepliesPage")
const ChangelogEntryPane = page(() => import("@/features/changelog/pages"), "EntryEditorPage")
const ChangelogHome = page(() => import("@/features/changelog/pages"), "ChangelogHome")
const ChangelogPane = page(() => import("@/features/changelog/pages"), "ChangelogPane")
const ChangelogsScreen = page(() => import("@/features/changelog/ChangelogsPage"), "ChangelogsPage")
const ChannelPage = page(() => import("@/features/settings/channels/ChannelPage"), "ChannelPage")
const ConnectedAppsPage = page(
  () => import("@/features/settings/connected-apps/ConnectedAppsPage"),
  "ConnectedAppsPage"
)
const ContactPage = page(() => import("@/features/contact/ContactPage"), "ContactPage")
const DocsPage = page(() => import("@/features/docs/DocsPage"), "DocsPage")
const FieldsPage = page(() => import("@/features/settings/fields/FieldsPage"), "FieldsPage")
const GalleryPage = page(() => import("@/features/designs/GalleryPage"), "default")
const HelpArticlePane = page(() => import("@/features/help/pages"), "ArticleEditorPage")
const HelpCenterPane = page(() => import("@/features/help/pages"), "CenterPane")
const HelpHome = page(() => import("@/features/help/pages"), "HelpHome")
const InboxSettings = page(() => import("@/features/settings/inboxes/InboxPage"), "InboxPage")
const InboxWebhooksPage = page(() => import("@/features/settings/inboxes/InboxWebhooksPage"), "InboxWebhooksPage")
const IncidentsPage = page(() => import("@/features/status/IncidentsPage"), "IncidentsPage")
const IssueTrackersPage = page(() => import("@/features/settings/issues/IssueTrackersPage"), "IssueTrackersPage")
const LabelsPage = page(() => import("@/features/settings/labels/LabelsPage"), "LabelsPage")
const ListPage = page(() => import("@/features/broadcasts/ListPage"), "ListPage")
const ListsHome = page(() => import("@/features/broadcasts/ListPage"), "ListsHome")
const MacrosPage = page(() => import("@/features/settings/macros/MacrosPage"), "MacrosPage")
const InsightsPage = page(() => import("@/features/insights/InsightsPage"), "InsightsPage")
const MembersReport = page(() => import("@/features/reports/ReportPages"), "MembersReport")
const MigrationPage = page(() => import("@/features/migrations/Wizard"), "MigrationPage")
const MigrationsPage = page(() => import("@/features/migrations/MigrationsPage"), "MigrationsPage")
const MonitorsPage = page(() => import("@/features/status/MonitorsPage"), "MonitorsPage")
const NewMigrationPage = page(() => import("@/features/migrations/Wizard"), "NewMigrationPage")
const NotificationsPage = page(() => import("@/features/settings/notifications/NotificationsPage"), "NotificationsPage")
const ProfilePage = page(() => import("@/features/settings/profile/ProfilePage"), "ProfilePage")
const RatingsReport = page(() => import("@/features/reports/ReportPages"), "RatingsReport")
const ReportsPane = page(() => import("@/features/reports/ReportPages"), "ReportsPane")
const RoadmapIdeaRedirect = page(() => import("@/features/roadmap/pages"), "IdeaRedirect")
const RoadmapPage = page(() => import("@/features/roadmap/pages"), "RoadmapPage")
const ProductsPage = page(() => import("@/features/settings/ProductsPage"), "ProductsPage")
const SettingsHome = page(() => import("@/features/settings/SettingsPage"), "SettingsHome")
const SignaturePage = page(() => import("@/features/settings/signature/SignaturePage"), "SignaturePage")
const SlaPage = page(() => import("@/features/settings/sla/SlaPage"), "SlaPage")
const SlackPage = page(() => import("@/features/settings/slack/SlackPage"), "SlackPage")
const SsoPage = page(() => import("@/features/settings/sso/SsoPage"), "SsoPage")
const StatusHome = page(() => import("@/features/status/StatusPages"), "StatusHome")
const StatusRedirect = page(() => import("@/features/status/StatusRedirect"), "StatusRedirect")
const TeamPage = page(() => import("@/features/team/TeamPage"), "TeamPage")
const TodayReport = page(() => import("@/features/reports/ReportPages"), "TodayReport")
const TrendsReport = page(() => import("@/features/reports/TrendsReport"), "TrendsReport")
const TriggeredHome = page(() => import("@/features/broadcasts/TriggeredHome"), "TriggeredHome")
const WebhookPage = page(() => import("@/features/settings/webhooks/WebhookPage"), "WebhookPage")
const WebhooksPage = page(() => import("@/features/settings/webhooks/WebhooksPage"), "WebhooksPage")
const WorkspacePage = page(() => import("@/features/settings/workspace/WorkspacePage"), "WorkspacePage")

export function PlaceRoutes() {
  return (
    <Routes>
      <Route path="migrations/new" element={<NewMigrationPage />} />
      <Route path="migrations/:migrationId" element={<MigrationPage />} />
      <Route path="migrations/:migrationId/:step" element={<MigrationPage />} />
      <Route path="contacts" element={<ContactPage />} />
      <Route path="contacts/:contactId" element={<ContactPage />} />
      <Route path="team" element={<TeamPage />} />
      <Route path="team/invites" element={<TeamPage tab="invites" />} />
      <Route path="team/teams" element={<TeamPage tab="teams" />} />
      <Route path="team/:memberId" element={<TeamPage />} />
      <Route path="insights" element={<InsightsPage />} />
      <Route path="reports/trends" element={<TrendsReport />} />
      <Route path="reports" element={<ReportsPane />}>
        <Route index element={<Navigate to="today" replace />} />
        <Route path="today" element={<TodayReport />} />
        <Route path="ratings" element={<RatingsReport />} />
        <Route path="members" element={<MembersReport />} />
        <Route path="*" element={<Navigate to="/reports" replace />} />
      </Route>
      <Route path="docs" element={<DocsPage tab="pages" />} />
      <Route path="docs/overview" element={<Navigate to="/docs" replace />} />
      <Route path="docs/page" element={<DocsPage tab="pages" />} />
      <Route path="docs/discussions" element={<DocsPage tab="discussions" />} />
      <Route path="docs/discussions/queue" element={<DocsPage tab="queue" />} />
      <Route path="docs/discussions/:discussionId" element={<DocsPage tab="discussions" />} />
      <Route path="broadcasts" element={<BroadcastsHome />} />
      <Route path="broadcasts/triggered" element={<TriggeredHome />} />
      <Route path="broadcasts/lists" element={<ListsHome />} />
      <Route path="broadcasts/lists/:listId" element={<ListPage />} />
      <Route path="broadcasts/designs" element={<GalleryPage />} />
      <Route path="broadcasts/:broadcastId" element={<BroadcastRoute />} />
      <Route path="status" element={<StatusHome />} />
      <Route path="incidents" element={<IncidentsPage />} />
      <Route path="incidents/:pageId/:incidentId" element={<IncidentsPage />} />
      <Route path="monitors" element={<MonitorsPage />} />
      <Route path="monitors/:monitorId" element={<MonitorsPage />} />
      <Route path="status-pages/:pageId" element={<StatusRedirect />} />
      <Route path="status-pages/:pageId/monitors" element={<StatusRedirect />} />
      <Route path="status-pages/:pageId/incidents/:incidentId" element={<StatusRedirect />} />
      <Route path="knowledge" element={<HelpHome />} />
      <Route path="knowledge/:centerId" element={<HelpCenterPane />} />
      <Route path="knowledge/:centerId/articles/:articleId" element={<HelpArticlePane />} />
      <Route path="board/ideas/:ideaId" element={<RoadmapIdeaRedirect />} />
      <Route path="board/*" element={<RoadmapPage />} />
      <Route path="updates" element={<ChangelogHome />} />
      <Route path="updates/changelogs" element={<ChangelogsScreen />} />
      <Route path="updates/:changelogId" element={<ChangelogPane />} />
      <Route path="updates/:changelogId/entries/:entryId" element={<ChangelogEntryPane />} />
      <Route path="analytics/*" element={<AnalyticsRoutes />} />
      <Route path="settings/teams" element={<Navigate to="/team/teams" replace />} />
      <Route path="settings">
        <Route index element={<SettingsHome />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="signature" element={<SignaturePage />} />
        <Route path="addresses" element={<AddressesPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="appearance" element={<AppearancePage />} />
        <Route path="workspace" element={<WorkspacePage />} />
        <Route path="members" element={<Navigate to="/team" replace />} />
        <Route path="inboxes/:inboxId" element={<InboxSettings />} />
        <Route path="inboxes/:inboxId/webhooks" element={<InboxWebhooksPage />} />
        <Route path="inboxes/:inboxId/channels/:channelId" element={<ChannelPage />} />
        <Route path="labels" element={<LabelsPage />} />
        <Route path="canned-replies" element={<CannedRepliesPage />} />
        <Route path="macros" element={<MacrosPage />} />
        <Route path="fields" element={<FieldsPage />} />
        <Route path="sla" element={<SlaPage />} />
        <Route path="automation" element={<AutomationPage />} />
        <Route path="api-keys" element={<ApiKeysPage />} />
        <Route path="connected-apps" element={<ConnectedAppsPage />} />
        <Route path="connected-apps/:assistant" element={<ConnectedAppsPage />} />
        <Route path="issue-trackers" element={<IssueTrackersPage />} />
        <Route path="sso" element={<SsoPage />} />
        <Route path="slack" element={<SlackPage />} />
        <Route path="webhooks" element={<WebhooksPage />} />
        <Route path="webhooks/:webhookId" element={<WebhookPage />} />
        <Route path="migrations" element={<MigrationsPage />} />
        <Route path="audit-log" element={<AuditLogPage />} />
        <Route path="new/*" element={<Navigate to="/setup" replace />} />
        <Route path="*" element={<Navigate to="/settings" replace />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
