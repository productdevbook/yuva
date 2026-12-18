import { useLingui } from "@lingui/react/macro"
import { useEffect } from "react"
import { useRouter } from "@hamur/adapter-react"

import { useLatest } from "@/hooks/use-latest"
import { onServiceWorkerNavigate, useUpdateDismissed, useWaitingUpdate } from "@/lib/pwa"
import { showToast } from "@/lib/toast"

export function UpdateNotice() {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const update = useWaitingUpdate()
  const [dismissed, dismiss] = useUpdateDismissed()
  const latest = useLatest({ update, dismiss, title: t`A new version of Yuva is ready.`, reload: t`Reload` })
  const due = !!update && !dismissed
  useEffect(() => {
    onServiceWorkerNavigate((path) => navigate(path))
    return () => onServiceWorkerNavigate(null)
  }, [navigate])
  useEffect(() => {
    if (!due) return
    const id = "update"
    showToast(latest.current.title, {
      id,
      duration: Infinity,
      action: { label: latest.current.reload, onAction: () => latest.current.update?.() },
      onDismiss: () => latest.current.dismiss(),
    })
  }, [due, latest])
  return null
}
