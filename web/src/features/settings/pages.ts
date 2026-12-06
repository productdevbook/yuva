import { useLingui } from "@lingui/react/macro"
import { useMemo } from "react"

import { useSession } from "@/lib/session"

export type SettingsPart =
  | "products"
  | "labels"
  | "canned-replies"
  | "macros"
  | "automation"
  | "sla"
  | "fields"
  | "members"
  | "teams"
  | "invites"
  | "api-keys"
  | "webhooks"
  | "connected-apps"
  | "issue-trackers"
  | "slack"
  | "workspace"
  | "migrations"
  | "sso"
  | "audit-log"
  | "profile"
  | "signature"
  | "addresses"
  | "notifications"
  | "appearance"

type Part = { key: SettingsPart; label: string; to: string; also?: string[]; names?: string[]; hidden?: boolean }

type SettingsPageInfo = { key: string; label: string; to: string; also: string[]; parts: Part[] }

export function useSettingsPages(): SettingsPageInfo[] {
  const { t } = useLingui()
  const { canManage, isOwner } = useSession()
  return useMemo(() => {
    const page = (key: string, label: string, all: Part[]): SettingsPageInfo => {
      const parts = all.filter((p) => !p.hidden)
      return { key, label, to: parts[0].to, also: all.flatMap((p) => [p.to, ...(p.also ?? [])]), parts }
    }
    return [
      page("products", t`Products`, [
        {
          key: "products",
          label: t`Products`,
          to: "/settings/products",
          also: ["/settings/inboxes"],
          names: [t`Inboxes and channels`, t`Channels`, t`Hours`, t`Sender`],
        },
      ]),
      page("inbox", t`Inbox`, [
        { key: "labels", label: t`Labels`, to: "/settings/labels" },
        {
          key: "canned-replies",
          label: t`Saved replies`,
          to: "/settings/canned-replies",
          names: [t`Canned replies`],
        },
        { key: "macros", label: t`Macros`, to: "/settings/macros" },
        { key: "automation", label: t`Rules`, to: "/settings/automation", names: [t`Automation`], hidden: !canManage },
        { key: "sla", label: t`Reply times`, to: "/settings/sla", names: ["SLA"], hidden: !canManage },
        { key: "fields", label: t`Fields`, to: "/settings/fields", hidden: !canManage },
      ]),
      page("team", t`Team`, [
        { key: "members", label: t`Members`, to: "/team" },
        { key: "teams", label: t`Teams`, to: "/team/teams" },
        { key: "invites", label: t`Invites`, to: "/team/invites", hidden: !canManage },
      ]),
      page("connections", t`Connections`, [
        { key: "api-keys", label: t`API keys`, to: "/settings/api-keys", names: [t`Developer`], hidden: !canManage },
        { key: "webhooks", label: t`Webhooks`, to: "/settings/webhooks", names: [t`Developer`], hidden: !canManage },
        { key: "connected-apps", label: t`Connected apps`, to: "/settings/connected-apps", names: ["MCP"] },
        { key: "issue-trackers", label: t`Issue trackers`, to: "/settings/issue-trackers", hidden: !canManage },
        { key: "slack", label: t`Slack`, to: "/settings/slack", hidden: !canManage },
      ]),
      page("workspace", t`Workspace`, [
        { key: "workspace", label: t`General`, to: "/settings/workspace" },
        {
          key: "migrations",
          label: t`Imports`,
          to: "/settings/migrations",
          also: ["/migrations"],
          hidden: !canManage,
        },
        {
          key: "sso",
          label: t`Single sign-on`,
          to: "/settings/sso",
          names: [t`SSO`, t`Security`],
          hidden: !isOwner,
        },
        { key: "audit-log", label: t`Audit log`, to: "/settings/audit-log", names: [t`Security`], hidden: !isOwner },
      ]),
      page("you", t`You`, [
        { key: "profile", label: t`Profile`, to: "/settings/profile" },
        { key: "signature", label: t`Signature`, to: "/settings/signature" },
        { key: "addresses", label: t`Addresses`, to: "/settings/addresses" },
        { key: "notifications", label: t`Notifications`, to: "/settings/notifications" },
        { key: "appearance", label: t`Appearance`, to: "/settings/appearance" },
      ]),
    ]
  }, [t, canManage, isOwner])
}
