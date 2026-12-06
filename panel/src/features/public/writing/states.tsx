import { useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, CircleDotIcon, PencilLineIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import type { Written } from "@/features/public/writing/useWriting"

export function useTextState() {
  const { t } = useLingui()
  const names = { draft: t`Draft`, published: t`Published`, changed: t`Unpublished changes` }
  return (text?: Pick<Written, "state" | "outdated">) =>
    !text ? t`Not written` : text.outdated ? t`Out of date` : names[text.state]
}

export function TextState({ state }: { state: Written["state"] }) {
  const name = useTextState()
  return (
    <Badge variant="outline">
      {state === "published" ? (
        <CircleCheckIcon className="text-good" />
      ) : state === "changed" ? (
        <CircleDotIcon className="text-warn" />
      ) : (
        <PencilLineIcon />
      )}
      {name({ state })}
    </Badge>
  )
}
