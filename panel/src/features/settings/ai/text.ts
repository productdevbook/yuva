import { useLingui } from "@lingui/react/macro"

import {
  ApiError,
  type AiHandoverReason,
  type AiOutcome,
  type AiProvider,
  type AiQuestionExpect,
  type AiStep,
  type AiStepError,
} from "@/lib/api"
import { useErrorText } from "@/lib/errors"

export const PROVIDERS: Record<AiProvider, { name: string; keys: string; terms: string[] }> = {
  anthropic: {
    name: "Claude",
    keys: "https://platform.claude.com/settings/keys",
    terms: [
      "https://platform.claude.com/docs/en/manage-claude/api-and-data-retention",
      "https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data",
    ],
  },
  openai: {
    name: "OpenAI",
    keys: "https://platform.openai.com/api-keys",
    terms: ["https://developers.openai.com/api/docs/guides/your-data"],
  },
}

export const textLink = (inboxId: string, documentId: string) => `/settings/ai/${inboxId}/texts/${documentId}`

export const checkLink = (inboxId: string, documentId: string) => `${textLink(inboxId, documentId)}/check`

export const knowledgeLink = (inboxId: string) => `/settings/ai/${inboxId}?tab=knowledge`

export const roundedUp = (usd: number) => (usd < 0.1 ? usd : Math.ceil(Number((usd * 100).toFixed(4))) / 100)

export function useMoney() {
  const { i18n } = useLingui()
  const format = (n: number, options: Intl.NumberFormatOptions) =>
    new Intl.NumberFormat(i18n.locale, { style: "currency", currency: "USD", ...options }).format(n)
  const exact = (n: number) =>
    n > 0 && n < 0.1
      ? format(n, { maximumSignificantDigits: 2 })
      : format(n, { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })
  return {
    exact,
    most: (n: number) => exact(roundedUp(n)),
    range: ({ low, high }: { low: number; high: number }) =>
      low >= 2
        ? ([
            format(Math.floor(low), { maximumFractionDigits: 0 }),
            format(Math.ceil(high), { maximumFractionDigits: 0 }),
          ] as const)
        : ([format(low, {}), format(high, {})] as const),
  }
}

export const wantsWorkspace = (error: unknown) =>
  error instanceof ApiError && error.code === "ai_key_refused" && error.field === "provider_workspace_id"

export const refusesKey = (error: unknown) =>
  error instanceof ApiError && (error.code === "ai_key_refused" || error.code === "ai_no_credit")

export function useAiError() {
  const { t } = useLingui()
  const text = useErrorText()
  return (error: unknown): string | undefined => {
    if (!error) return undefined
    if (!(error instanceof ApiError)) return text(error)
    const detail = error.detail ?? ""
    switch (error.code) {
      case "ai_key_refused": {
        if (wantsWorkspace(error))
          return t`This key belongs to a whole organization. Enter the ID of the Claude workspace to use.`
        if (detail.includes("admin key")) return t`This is an admin key. Create a normal API key.`
        const model = /no access to (\S+)/.exec(detail)?.[1]
        if (model) return t`This key has no access to ${model}.`
        return t`The provider refused this key.`
      }
      case "ai_no_credit":
        return t`The key works, but the account has no credit or reached its spend limit.`
      case "ai_not_connected":
        return t`Connect Claude or OpenAI first.`
      case "ai_no_knowledge":
        return t`There is nothing to answer from yet. Publish an article or add a text that customers may be told.`
      case "ai_consent_missing":
        return t`The customer has not agreed to the AI agent yet.`
      case "ai_draft_edited":
        return t`An edited draft is waiting. Send or discard it first.`
      case "ai_paused":
        return detail.includes("budget")
          ? t`This month’s budget is spent. Raise it to go on.`
          : t`The AI agent has stopped: the provider reports a problem with the key or the account.`
      case "ai_question_answered_again":
        return t`A newer run answered this question. Look at the new answer first.`
      case "ai_question_source_gone":
        return t`The customer’s message was removed or moved, so this question can no longer be saved.`
      case "confirm_cost_mismatch":
        return t`The expected cost went up since you looked. Check it and confirm again.`
      case "limit_reached": {
        const most = /\d+/.exec(detail)?.[0]
        return most ? t`An inbox can have at most ${most} saved questions. Delete one first.` : text(error)
      }
      case "ai_provider_error":
        return t`The provider did not answer. Try again.`
      case "hosted_limit": {
        const most = /\d+/.exec(detail)?.[0]
        return most ? t`An inbox can have at most ${most} texts and files.` : text(error)
      }
      case "file_too_large":
        return t`The file is too large.`
      case "document_not_read":
        return t`The file is being read.`
      case "document_unreadable":
        if (detail.includes("encrypted")) return t`The file is protected. Remove the protection, then add it again.`
        if (detail.includes("no text")) return t`The file has no text.`
        if (detail.includes("100 pages")) return t`A PDF can have at most 100 pages.`
        if (detail.includes("400000")) return t`The file has more than 400,000 characters of text.`
        if (detail.includes("must be")) return t`This file type is not allowed.`
        return t`The file is damaged or cannot be read.`
    }
    return text(error)
  }
}

export function useOutcomeText(): Record<AiOutcome, string> {
  const { t } = useLingui()
  return {
    answer: t`Answer`,
    ask: t`Question back`,
    greeting: t`Greeting`,
    thanks: t`Reply to thanks`,
    hand_over: t`Handed over to the team`,
  }
}

export function useExpectText(): Record<AiQuestionExpect, string> {
  const { t } = useLingui()
  return { answer: t`An answer`, hand_over: t`Hand over to the team` }
}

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

export function useStepText() {
  const { t } = useLingui()
  const steps: Record<AiStep["step"], string> = {
    understand: t`Understand the question`,
    answer: t`Write the answer`,
    check: t`Check it against the sources`,
  }
  const errors: Record<AiStepError, string> = {
    busy: t`No answer from the provider`,
    down: t`No answer from the provider`,
    refused: t`The provider declined to answer`,
    cut: t`The answer was not usable`,
    schema: t`The answer was not usable`,
    key: t`The provider refused this key.`,
    credit: t`The key works, but the account has no credit or reached its spend limit.`,
    model: t`The key has no access to the model it needs`,
  }
  return { stepOf: (s: AiStep) => steps[s.step] ?? s.step, errorOf: (e: AiStepError) => errors[e] ?? e }
}
