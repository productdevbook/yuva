import { useState } from "react"

import { orderByFocus } from "@/features/setup/setup"
import { useSetupState } from "@/features/setup/queries"
import { useSession } from "@/lib/session"

function hiddenKey(ws: string, member: string) {
  return `home-setup-hidden:${ws}:${member}`
}

function useSetupHidden(): [boolean, () => void] {
  const { workspaceId, membership } = useSession()
  const key = hiddenKey(workspaceId, membership.member_id)
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(key) === "1"
    } catch {
      return false
    }
  })
  const hide = () => {
    setHidden(true)
    try {
      localStorage.setItem(key, "1")
    } catch {
      // Storage can be blocked; the item then stays hidden until the page reloads.
    }
  }
  return [hidden, hide]
}

export function useSetupProgress(): { done: number; total: number; hide: () => void } | null {
  const { canManage, membership } = useSession()
  const [hidden, hide] = useSetupHidden()
  const state = useSetupState(canManage && !hidden)
  const items = state.data?.setup ? orderByFocus(state.data.setup.items, membership.workspace.focus) : []
  const done = items.filter((i) => i.done).length
  if (!canManage || hidden || items.length === 0 || done === items.length) return null
  return { done, total: items.length, hide }
}
