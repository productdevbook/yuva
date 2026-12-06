import { useLingui } from "@lingui/react/macro"

import { useSession } from "@/lib/session"

type Part = { key: string; label: string; to: string; hidden?: boolean }

export type SettingsArea = { key: string; label: string; parts: Part[] }

export function useSettingsAreas(): SettingsArea[] {
  const { t } = useLingui()
  const { canManage, isOwner } = useSession()
  const areas: SettingsArea[] = [
    {
      key: "products",
      label: t`Products`,
      parts: [{ key: "products", label: t`Products`, to: "/settings/products" }],
    },
    {
      key: "inbox",
      label: t`Inbox`,
      parts: [
        { key: "labels", label: t`Labels`, to: "/settings/labels" },
        { key: "canned-replies", label: t`Saved replies`, to: "/settings/canned-replies" },
        { key: "macros", label: t`Macros`, to: "/settings/macros" },
        { key: "automation", label: t`Rules`, to: "/settings/automation", hidden: !canManage },
        { key: "sla", label: t`Reply times`, to: "/settings/sla", hidden: !canManage },
        { key: "fields", label: t`Fields`, to: "/settings/fields", hidden: !canManage },
      ],
    },
    {
      key: "team",
      label: t`Team`,
      parts: [
        { key: "members", label: t`Members`, to: "/team" },
        { key: "teams", label: t`Teams`, to: "/team/teams" },
        { key: "invites", label: t`Invites`, to: "/team/invites", hidden: !canManage },
      ],
    },
    {
      key: "connections",
      label: t`Connections`,
      parts: [
        { key: "api-keys", label: t`API keys`, to: "/settings/api-keys", hidden: !canManage },
        { key: "webhooks", label: t`Webhooks`, to: "/settings/webhooks", hidden: !canManage },
        { key: "connected-apps", label: t`Connected apps`, to: "/settings/connected-apps" },
        { key: "issue-trackers", label: t`Issue trackers`, to: "/settings/issue-trackers", hidden: !canManage },
        { key: "slack", label: t`Slack`, to: "/settings/slack", hidden: !canManage },
      ],
    },
    {
      key: "workspace",
      label: t`Workspace`,
      parts: [
        { key: "workspace", label: t`General`, to: "/settings/workspace" },
        { key: "migrations", label: t`Imports`, to: "/settings/migrations", hidden: !canManage },
        { key: "sso", label: t`Single sign-on`, to: "/settings/sso", hidden: !isOwner },
        { key: "audit-log", label: t`Audit log`, to: "/settings/audit-log", hidden: !isOwner },
      ],
    },
    {
      key: "you",
      label: t`You`,
      parts: [
        { key: "profile", label: t`Profile`, to: "/settings/profile" },
        { key: "signature", label: t`Signature`, to: "/settings/signature" },
        { key: "addresses", label: t`Addresses`, to: "/settings/addresses" },
        { key: "notifications", label: t`Notifications`, to: "/settings/notifications" },
        { key: "appearance", label: t`Appearance`, to: "/settings/appearance" },
      ],
    },
  ]
  return areas.map((a) => ({ ...a, parts: a.parts.filter((p) => !p.hidden) }))
}
