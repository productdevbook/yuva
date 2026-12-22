import { useLingui } from "@lingui/react/macro"
import { useRef } from "react"
import { useRouter } from "@hamur/adapter-react"

import { useDuplicateBroadcast } from "@/features/broadcasts/broadcastQueries"
import { broadcastLink } from "@/features/broadcasts/link"
import { useScoped } from "@/features/broadcasts/useScoped"
import { useRefreshDesigns } from "@/features/designs/designQueries"
import type { Broadcast } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import type { PageAction } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

export function useMayCreate() {
  const { canManage, membership } = useSession()
  return canManage && membership.workspace.broadcasts?.mode !== "off"
}

export function useDuplication(b: Pick<Broadcast, "id"> | undefined, before?: () => Promise<unknown>): PageAction[] {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const at = useScoped()
  const errorText = useErrorText()
  const mayCreate = useMayCreate()
  const refreshDesigns = useRefreshDesigns()
  const copy = useDuplicateBroadcast(b?.id ?? "")
  const saving = useRef(false)
  if (!b || !mayCreate) return []
  const run = async () => {
    if (saving.current || copy.isPending) return
    saving.current = true
    try {
      await before?.()
    } catch (e) {
      return toast(errorText(e))
    } finally {
      saving.current = false
    }
    copy.mutate(undefined, {
      onSuccess: (made) => {
        refreshDesigns()
        void navigate(at(broadcastLink(made.id)))
      },
      onError: (e) => toast(errorText(e)),
    })
  }
  return [{ id: "broadcast-duplicate", label: t`Duplicate`, keys: "D", run: () => void run() }]
}
