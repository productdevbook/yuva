import { useLingui } from "@lingui/react/macro"

import type { Member } from "@/lib/api"
import { useAllViewers } from "@/lib/presence"

export function useMemberStatus() {
  const { t } = useLingui()
  const viewers = useAllViewers()
  return (m: Member) => {
    if (m.availability === "away") return { text: t`Away` }
    if (!m.online) return { text: t`Offline` }
    const conversationId = [...viewers].find(([, ids]) => ids.includes(m.id))?.[0]
    return { text: conversationId ? t`Looking at a conversation` : t`Online`, conversationId }
  }
}

export function useRoleHint() {
  const { t } = useLingui()
  return {
    owner: t`Owners can do everything, including billing and deleting the workspace.`,
    admin: t`Admins see every inbox and manage products, channels and members.`,
    agent: t`Agents see the inboxes they were given and answer in them.`,
  }
}
