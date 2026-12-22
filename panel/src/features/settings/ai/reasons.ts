import { useLingui } from "@lingui/react/macro"

import type { AiHandoverReason } from "@/lib/api"

export function useReasonText() {
  const { t } = useLingui()
  return (reason: AiHandoverReason | undefined) => {
    const reasons: Record<AiHandoverReason, string> = {
      asked: t`The customer asked for a person.`,
      not_in_sources: t`Nothing the agent knows answers this.`,
      needs_person: t`It needs an account, a decision or an action.`,
      instructions: t`Your instructions say so.`,
      unsure: t`The answer did not pass the check, or was not usable.`,
      language: t`The agent does not answer in this language by itself.`,
      attachment: t`The customer sent only files.`,
      limit: t`There were too many messages or answers.`,
      provider: t`The provider did not answer, or reports a problem with the key or the account.`,
      budget: t`The budget ran out on the way.`,
      turned_off: t`The agent was turned off.`,
    }
    return reason && reasons[reason]
  }
}
