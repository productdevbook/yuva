import { useLingui } from "@lingui/react/macro"

import { Pill } from "@/components/Pill"
import type { Written } from "@/features/public/writing/useWriting"

export function useTextState() {
  const { t } = useLingui()
  const names = { draft: t`Draft`, published: t`Published`, changed: t`Unpublished changes` }
  return (text?: Pick<Written, "state" | "outdated">) =>
    !text ? t`Not written` : text.outdated ? t`Out of date` : names[text.state]
}

export function TextState({ state }: { state: Written["state"] }) {
  const name = useTextState()
  return <Pill tone={state === "published" ? "good" : state === "changed" ? "warn" : "neutral"}>{name({ state })}</Pill>
}
