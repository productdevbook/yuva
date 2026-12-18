import { usePwa } from "@hamur/pwa/react"
import { useLingui } from "@lingui/react/macro"
import { useEffect } from "react"

import { useLatest } from "@/hooks/use-latest"
import { setUpdateDismissed, useUpdateDismissed } from "@/lib/pwa"
import { showToast } from "@/lib/toast"

export function UpdateNotice() {
  const { t } = useLingui()
  const { needRefresh, update } = usePwa()
  const dismissed = useUpdateDismissed()
  const latest = useLatest({ title: t`A new version of Yuva is ready.`, reload: t`Reload` })
  const due = needRefresh && !dismissed
  useEffect(() => {
    if (!due) return
    const id = "update"
    showToast(latest.current.title, {
      id,
      duration: Infinity,
      action: { label: latest.current.reload, onAction: () => void update() },
      onDismiss: () => setUpdateDismissed(true),
    })
  }, [due, latest, update])
  return null
}
