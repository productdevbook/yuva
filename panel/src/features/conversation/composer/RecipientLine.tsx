import { useLingui } from "@lingui/react/macro"

import { InputGroupButton } from "@/components/ui/input-group"
import type { Reply } from "@/features/conversation/composer/useReply"

export const TO_ID = "reply-to"
export const CC_ID = "reply-cc"
export const FROM_ID = "reply-from"

export function RecipientLine({ reply, onOpen }: { reply: Reply; onOpen: () => void }) {
  const { t } = useLingui()
  const { to, cc, fields, sender, editing } = reply
  const own = sender.domain ? sender.value : sender.picked
  const parts = [
    `${t`To`} ${to}`,
    !editing && cc.length > 0 && `${t`Cc`} ${cc.join(", ")}`,
    !editing && fields.bcc.length > 0 && `${t`Bcc`} ${fields.bcc.join(", ")}`,
    own && `${t`From`} ${own}`,
  ]
  return (
    <InputGroupButton onClick={onOpen} aria-expanded={false} className="min-w-0 shrink">
      <span className="truncate">{parts.filter(Boolean).join(" · ")}</span>
    </InputGroupButton>
  )
}
