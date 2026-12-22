import { useLingui } from "@lingui/react/macro"

import { ApiError } from "@/lib/api"

export type ConditionIssue = { at: number; text: string }

export const apiError = (e: unknown) => (e instanceof ApiError && e.status === 400 && e.detail) || e

export function useRuleError(change: { error: unknown; isError: boolean; reset: () => void }) {
  const { t } = useLingui()
  const error = apiError(change.error)
  const found = typeof error === "string" ? /^conditions\[(\d+)\](?:\.|: )(.+)$/.exec(error) : null
  const issue: ConditionIssue | undefined = found
    ? {
        at: Number(found[1]),
        text: found[2]!.endsWith("has no spaces or commas") ? t`Write it without spaces or commas.` : found[2]!,
      }
    : undefined
  return {
    issue,
    error: issue ? t`Check the fields above.` : error,
    clear: () => {
      if (change.isError) change.reset()
    },
  }
}
