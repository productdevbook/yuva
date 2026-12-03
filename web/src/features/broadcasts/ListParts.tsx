import { Trans, useLingui } from "@lingui/react/macro"
import { MailWarningIcon } from "lucide-react"

export function NeedsSender() {
  const { t } = useLingui()
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warn/12 px-2 py-px text-caption font-medium text-warn"
      title={t`No e-mail channel that can send its confirmation and welcome mails`}
      data-testid="list-needs-sender-badge"
    >
      <MailWarningIcon className="size-3" />
      <Trans>Needs a sender</Trans>
    </span>
  )
}
