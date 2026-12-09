import { type ComponentType } from "react"
import { Navigate, Route, Routes, useParams } from "react-router"

import { useIsMobile } from "@/hooks/use-mobile"
import { useSettingsAreas } from "@/features/settings/pages"
import { SettingsIndex } from "@/features/settings/SettingsPage"
import { lazy } from "@/lib/lazy"

function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(() => load().then((m) => ({ default: m[name] })))
}

const AddressesPage = page(() => import("@/features/settings/you/AddressesPage"), "AddressesPage")
const ApiKeyNewPage = page(() => import("@/features/settings/connections/ApiKeyNewPage"), "ApiKeyNewPage")
const ApiKeysPage = page(() => import("@/features/settings/connections/ApiKeysPage"), "ApiKeysPage")
const AppearancePage = page(() => import("@/features/settings/you/AppearancePage"), "AppearancePage")
const AssistantPage = page(() => import("@/features/settings/connections/AssistantPage"), "AssistantPage")
const AuditLogPage = page(() => import("@/features/settings/workspace/AuditLogPage"), "AuditLogPage")
const ChannelPage = page(() => import("@/features/settings/products/ChannelPage"), "ChannelPage")
const ConnectedAppsPage = page(() => import("@/features/settings/connections/ConnectedAppsPage"), "ConnectedAppsPage")
const FieldsPage = page(() => import("@/features/settings/inbox/FieldsPage"), "FieldsPage")
const InvitesPage = page(() => import("@/features/settings/team/InvitesPage"), "InvitesPage")
const IssueTrackersPage = page(() => import("@/features/settings/connections/IssueTrackersPage"), "IssueTrackersPage")
const LabelsPage = page(() => import("@/features/settings/inbox/LabelsPage"), "LabelsPage")
const MacroPage = page(() => import("@/features/settings/inbox/MacroPage"), "MacroPage")
const MacrosPage = page(() => import("@/features/settings/inbox/MacrosPage"), "MacrosPage")
const MemberPage = page(() => import("@/features/settings/team/MemberPage"), "MemberPage")
const MembersPage = page(() => import("@/features/settings/team/MembersPage"), "MembersPage")
const MigrationPage = page(() => import("@/features/migrations/MigrationPage"), "default")
const MigrationsPage = page(() => import("@/features/migrations/MigrationsPage"), "default")
const NewMigrationPage = page(() => import("@/features/migrations/MigrationPage"), "NewMigrationPage")
const NotificationsPage = page(() => import("@/features/settings/you/NotificationsPage"), "NotificationsPage")
const PolicyPage = page(() => import("@/features/settings/inbox/PolicyPage"), "PolicyPage")
const ProductSettingsPage = page(
  () => import("@/features/settings/products/ProductSettingsPage"),
  "ProductSettingsPage"
)
const ProductsPage = page(() => import("@/features/settings/products/ProductsPage"), "ProductsPage")
const ProfilePage = page(() => import("@/features/settings/you/ProfilePage"), "ProfilePage")
const RulePage = page(() => import("@/features/settings/rules/RulePage"), "RulePage")
const RulesPage = page(() => import("@/features/settings/rules/RulesPage"), "RulesPage")
const SavedRepliesPage = page(() => import("@/features/settings/inbox/SavedRepliesPage"), "SavedRepliesPage")
const SignaturePage = page(() => import("@/features/settings/you/SignaturePage"), "SignaturePage")
const SlackPage = page(() => import("@/features/settings/slack/SlackPage"), "SlackPage")
const SlaPage = page(() => import("@/features/settings/inbox/SlaPage"), "SlaPage")
const SsoPage = page(() => import("@/features/settings/workspace/SsoPage"), "SsoPage")
const TeamPage = page(() => import("@/features/settings/team/TeamPage"), "TeamPage")
const TeamsPage = page(() => import("@/features/settings/team/TeamsPage"), "TeamsPage")
const WebhookPage = page(() => import("@/features/settings/connections/WebhookPage"), "WebhookPage")
const WebhooksPage = page(() => import("@/features/settings/connections/WebhooksPage"), "WebhooksPage")
const WorkspacePage = page(() => import("@/features/settings/workspace/WorkspacePage"), "WorkspacePage")

function AreaStart() {
  const { area: key } = useParams()
  const narrow = useIsMobile()
  const area = useSettingsAreas().find((a) => a.key === key)
  if (narrow) return <SettingsIndex />
  return <Navigate to={area?.parts[0]?.to ?? "/settings/products"} replace />
}

function InboxWebhooks() {
  return <Navigate to={`/settings/webhooks?inbox=${useParams().inboxId}`} replace />
}

export function SettingsRoutes() {
  return (
    <Routes>
      <Route path="products" element={<ProductsPage />} />
      <Route path="inboxes/:inboxId" element={<ProductSettingsPage />} />
      <Route path="inboxes/:inboxId/webhooks" element={<InboxWebhooks />} />
      <Route path="inboxes/:inboxId/channels/:channelId" element={<ChannelPage />} />
      <Route path="labels" element={<LabelsPage />} />
      <Route path="canned-replies" element={<SavedRepliesPage />} />
      <Route path="macros" element={<MacrosPage />} />
      <Route path="macros/:macroId" element={<MacroPage />} />
      <Route path="automation" element={<RulesPage />} />
      <Route path="automation/:ruleId" element={<RulePage />} />
      <Route path="sla" element={<SlaPage />} />
      <Route path="sla/:policyId" element={<PolicyPage />} />
      <Route path="fields" element={<FieldsPage />} />
      <Route path="members" element={<Navigate to="/team" replace />} />
      <Route path="teams" element={<Navigate to="/team/teams" replace />} />
      <Route path="api-keys" element={<ApiKeysPage />} />
      <Route path="api-keys/new" element={<ApiKeyNewPage />} />
      <Route path="webhooks" element={<WebhooksPage />} />
      <Route path="webhooks/:webhookId" element={<WebhookPage />} />
      <Route path="connected-apps" element={<ConnectedAppsPage />} />
      <Route path="connected-apps/:assistant" element={<AssistantPage />} />
      <Route path="issue-trackers" element={<IssueTrackersPage />} />
      <Route path="slack" element={<SlackPage />} />
      <Route path="workspace" element={<WorkspacePage />} />
      <Route path="migrations" element={<MigrationsPage />} />
      <Route path="sso" element={<SsoPage />} />
      <Route path="audit-log" element={<AuditLogPage />} />
      <Route path="profile" element={<ProfilePage />} />
      <Route path="signature" element={<SignaturePage />} />
      <Route path="addresses" element={<AddressesPage />} />
      <Route path="notifications" element={<NotificationsPage />} />
      <Route path="appearance" element={<AppearancePage />} />
      <Route path="new/*" element={<Navigate to="/setup" replace />} />
      <Route path=":area" element={<AreaStart />} />
      <Route index element={<AreaStart />} />
      <Route path="*" element={<Navigate to="/settings/products" replace />} />
    </Routes>
  )
}

export function TeamRoutes() {
  return (
    <Routes>
      <Route index element={<MembersPage />} />
      <Route path="invites" element={<InvitesPage />} />
      <Route path="teams" element={<TeamsPage />} />
      <Route path="teams/:teamId" element={<TeamPage />} />
      <Route path=":memberId" element={<MemberPage />} />
    </Routes>
  )
}

export function MigrationRoutes() {
  return (
    <Routes>
      <Route index element={<Navigate to="/settings/migrations" replace />} />
      <Route path="new" element={<NewMigrationPage />} />
      <Route path=":migrationId/:step?" element={<MigrationPage />} />
    </Routes>
  )
}
