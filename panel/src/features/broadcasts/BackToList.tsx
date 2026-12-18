import { Trans } from "@lingui/react/macro"
import { useRouter } from "@hamur/adapter-react"

import { BackButton } from "@/components/BackButton"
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

export function BackToList({ b }: { b: Pick<Broadcast, "kind"> | undefined }) {
  const { navigate } = useRouter()
  const triggered = b?.kind === "triggered"
  const back = useListAddress(triggered)
  const go = () => void navigate(back)
  useHotkeys({ Escape: go })
  return <BackButton onClick={go}>{triggered ? <Trans>Triggered</Trans> : <Trans>Broadcasts</Trans>}</BackButton>
}
