import { useLingui } from "@lingui/react/macro"
import { useRouter } from "@hamur/adapter-react"

import type { Crumb } from "@/components/PageBar"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useQueryString } from "@/hooks/use-query"
import type { Broadcast } from "@/lib/api"

export function useBackAddress(path: string) {
  const search = useQueryString()
  const params = new URLSearchParams(search)
  const view = params.get("from")
  for (const key of ["tab", "from", "edit", "lang", "import", "subscriber"]) params.delete(key)
  if (view) params.set("tab", view)
  const kept = params.toString()
  return `${path}${kept ? `?${kept}` : ""}`
}

export function useListAddress(triggered: boolean) {
  return useBackAddress(triggered ? "/broadcasts/triggered" : "/broadcasts")
}

export function useBroadcastTrail(b: Pick<Broadcast, "kind"> | undefined): Crumb[] {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const triggered = b?.kind === "triggered"
  const back = useListAddress(triggered)
  useHotkeys({ Escape: () => void navigate(back) })
  return [{ label: triggered ? t`Triggered` : t`Broadcasts`, to: back }]
}
