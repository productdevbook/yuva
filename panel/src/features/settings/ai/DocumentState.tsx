import { Trans, useLingui } from "@lingui/react/macro"

import { Dot } from "@/components/SettingsBlocks"
import type { Told } from "@/features/settings/ai/changes"
import type { AiDocumentError, AiDocumentState } from "@/lib/api"

export function ToldText({ told }: { told: Told }) {
  switch (told) {
    case "never":
      return <Trans>Not used</Trans>
    case "team":
      return <Trans>Team only</Trans>
    case "checked":
      return <Trans>Customers, once checked</Trans>
    default:
      return <Trans>Customers</Trans>
  }
}

export function ReadState({ state }: { state: AiDocumentState }) {
  switch (state) {
    case "ready":
      return (
        <Dot tone="good">
          <Trans>Ready</Trans>
        </Dot>
      )
    case "to_review":
      return (
        <Dot tone="warn">
          <Trans>To check</Trans>
        </Dot>
      )
    case "failed":
      return (
        <Dot tone="late">
          <Trans>Failed</Trans>
        </Dot>
      )
    default:
      return (
        <Dot tone="warn">
          <Trans>Being read</Trans>
        </Dot>
      )
  }
}

export function useDocumentReason() {
  const { t } = useLingui()
  return (reason: AiDocumentError | undefined) => {
    const reasons: Record<AiDocumentError, string> = {
      budget: t`This month’s budget is spent. Raise it to go on.`,
      cost_limit: t`Going on could cost more than was confirmed.`,
      not_connected: t`Connect Claude or OpenAI first.`,
      provider: t`The provider did not answer, or reports a problem with the key or the account.`,
      page_too_long: t`One page holds more text than can be read at once.`,
      unreadable: t`Some pages could not be read.`,
      no_text: t`The file has no text.`,
      too_long: t`The file has more than 400,000 characters of text.`,
    }
    return reason && reasons[reason]
  }
}
