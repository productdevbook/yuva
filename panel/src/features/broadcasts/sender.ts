import { useLingui } from "@lingui/react/macro"

import { useInboxChannels } from "@/features/broadcasts/listQueries"
import type { Channel } from "@/lib/api"

type SenderState = "ready" | "no_smtp" | "no_from"

export function senderState({ email }: Channel): SenderState {
  if (!email || (!email.smtp?.host && !email.broadcast_smtp?.host)) return "no_smtp"
  if ((email.from_address || email.address).startsWith("*@")) return "no_from"
  return "ready"
}

export function useSenderText(): Record<SenderState, string> {
  const { t } = useLingui()
  return {
    ready: t`Ready to send`,
    no_smtp: t`No SMTP account`,
    no_from: t`Catch-all without a From address`,
  }
}

export function addressOf(c: Channel | undefined) {
  return c?.email ? c.email.from_address || c.email.address : undefined
}

export function useReadySender(inboxId: string) {
  return useInboxChannels(inboxId).data?.find((c) => c.kind === "email" && senderState(c) === "ready")
}
