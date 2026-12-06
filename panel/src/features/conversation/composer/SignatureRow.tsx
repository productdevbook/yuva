import { Trans } from "@lingui/react/macro"

import { MailHtml } from "@/components/mail/MailHtml"
import { InputGroupAddon, InputGroupButton } from "@/components/ui/input-group"

export function SignatureRow({ html, off, onToggle }: { html: string; off: boolean; onToggle: () => void }) {
  return (
    <InputGroupAddon align="block-end" onClick={() => undefined}>
      <div className="max-h-24 min-w-0 flex-1 overflow-y-auto opacity-60" hidden={off}>
        <MailHtml html={html} images />
      </div>
      <InputGroupButton aria-pressed={off} onClick={onToggle}>
        {off ? <Trans>Add your signature</Trans> : <Trans>Leave it out</Trans>}
      </InputGroupButton>
    </InputGroupAddon>
  )
}
