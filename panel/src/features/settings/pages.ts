import { useLingui } from "@lingui/react/macro"
import {
  AtSignIcon,
  BellIcon,
  BlocksIcon,
  BotIcon,
  BugIcon,
  Building2Icon,
  CircleUserRoundIcon,
  ClockIcon,
  FileDownIcon,
  ImportIcon,
  KeyRoundIcon,
  LayoutGridIcon,
  MailIcon,
  MessageSquareTextIcon,
  PackageIcon,
  PaletteIcon,
  ScrollTextIcon,
  SettingsIcon,
  ShieldCheckIcon,
  ShieldIcon,
  SignatureIcon,
  MessagesSquareIcon,
  TagIcon,
  TagsIcon,
  UserRoundIcon,
  UsersIcon,
  WandSparklesIcon,
  WebhookIcon,
  WorkflowIcon,
  type LucideIcon,
} from "lucide-react"

import { useAiOff } from "@/features/settings/ai/useAi"
import { useSession } from "@/lib/session"

export type PartRole = "admin" | "owner"

type Part = { key: string; label: string; to: string; icon: LucideIcon; hidden?: boolean; role?: PartRole }

const OWNER = new Set(["sso", "audit-log"])

const ADMIN = new Set([
  "automation",
  "sla",
  "people-tags",
  "fields",
  "invites",
  "api-keys",
  "webhooks",
  "issue-trackers",
  "slack",
  "migrations",
  "exports",
])

export type SettingsArea = { key: string; label: string; parts: Part[] }

export function useSettingsAreas(): SettingsArea[] {
  const { t } = useLingui()
  const { canManage, isOwner } = useSession()
  const noAi = useAiOff()
  const areas: SettingsArea[] = [
    {
      key: "products",
      label: t`Products`,
      parts: [{ key: "products", label: t`Products and channels`, to: "/settings/products", icon: PackageIcon }],
    },
    {
      key: "inbox",
      label: t`Inbox`,
      parts: [
        { key: "labels", label: t`Labels`, to: "/settings/labels", icon: TagIcon },
        { key: "canned-replies", label: t`Saved replies`, to: "/settings/canned-replies", icon: MessageSquareTextIcon },
        { key: "macros", label: t`Macros`, to: "/settings/macros", icon: WandSparklesIcon },
        { key: "automation", label: t`Rules`, to: "/settings/automation", hidden: !canManage, icon: WorkflowIcon },
        { key: "sla", label: t`Reply times`, to: "/settings/sla", hidden: !canManage, icon: ClockIcon },
        { key: "people-tags", label: t`People tags`, to: "/settings/people-tags", hidden: !canManage, icon: TagsIcon },
        { key: "fields", label: t`Fields`, to: "/settings/fields", hidden: !canManage, icon: LayoutGridIcon },
      ],
    },
    {
      key: "ai",
      label: t`AI agent`,
      parts: [{ key: "ai", label: t`AI agent`, to: "/settings/ai", hidden: noAi, icon: BotIcon }],
    },
    {
      key: "team",
      label: t`Team`,
      parts: [
        { key: "members", label: t`Members`, to: "/team", icon: UserRoundIcon },
        { key: "teams", label: t`Teams`, to: "/team/teams", icon: UsersIcon },
        { key: "invites", label: t`Invites`, to: "/team/invites", hidden: !canManage, icon: MailIcon },
        { key: "roles", label: t`Roles`, to: "/settings/roles", icon: ShieldIcon },
      ],
    },
    {
      key: "connections",
      label: t`Connections`,
      parts: [
        { key: "api-keys", label: t`API keys`, to: "/settings/api-keys", hidden: !canManage, icon: KeyRoundIcon },
        { key: "webhooks", label: t`Webhooks`, to: "/settings/webhooks", hidden: !canManage, icon: WebhookIcon },
        { key: "connected-apps", label: t`Connected apps`, to: "/settings/connected-apps", icon: BlocksIcon },
        {
          key: "issue-trackers",
          label: t`Issue trackers`,
          to: "/settings/issue-trackers",
          hidden: !canManage,
          icon: BugIcon,
        },
        { key: "slack", label: t`Slack`, to: "/settings/slack", hidden: !canManage, icon: MessagesSquareIcon },
      ],
    },
    {
      key: "workspace",
      label: t`Workspace`,
      parts: [
        { key: "workspace", label: t`General`, to: "/settings/workspace", icon: SettingsIcon },
        { key: "migrations", label: t`Imports`, to: "/settings/migrations", hidden: !canManage, icon: ImportIcon },
        { key: "exports", label: t`Exports`, to: "/settings/exports", hidden: !canManage, icon: FileDownIcon },
        { key: "sso", label: t`Single sign-on`, to: "/settings/sso", hidden: !isOwner, icon: ShieldCheckIcon },
        { key: "audit-log", label: t`Audit log`, to: "/settings/audit-log", hidden: !isOwner, icon: ScrollTextIcon },
        { key: "workspaces", label: t`Workspaces`, to: "/account", icon: Building2Icon },
      ],
    },
    {
      key: "you",
      label: t`You`,
      parts: [
        { key: "profile", label: t`Profile`, to: "/settings/profile", icon: CircleUserRoundIcon },
        { key: "signature", label: t`Signature`, to: "/settings/signature", icon: SignatureIcon },
        { key: "addresses", label: t`Addresses`, to: "/settings/addresses", icon: AtSignIcon },
        { key: "notifications", label: t`Notifications`, to: "/settings/notifications", icon: BellIcon },
        { key: "appearance", label: t`Appearance`, to: "/settings/appearance", icon: PaletteIcon },
      ],
    },
  ]
  return areas.map((a) => ({
    ...a,
    parts: a.parts
      .filter((p) => !p.hidden)
      .map((p) => ({ ...p, role: OWNER.has(p.key) ? "owner" : ADMIN.has(p.key) ? "admin" : undefined })),
  }))
}
