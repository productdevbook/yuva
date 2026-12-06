import { orderByFocus } from "@/features/setup/setup"
import { useHome } from "@/features/setup/queries"
import { useSession } from "@/lib/session"

export function useSetupProgress() {
  const { canManage, membership } = useSession()
  const state = useHome(canManage)
  const items = state.data?.setup ? orderByFocus(state.data.setup.items, membership.workspace.focus) : []
  const done = items.filter((i) => i.done).length
  return done < items.length ? { done, total: items.length } : null
}
