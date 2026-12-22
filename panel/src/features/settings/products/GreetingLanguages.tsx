import { Trans, useLingui } from "@lingui/react/macro"

import type { ChatField } from "@/features/settings/products/chatForm"
import type { Greetings } from "@/features/settings/products/greetings"
import { TextLanguages } from "@/features/settings/products/TextLanguages"

const FIELD = "greeting_translations."

export function GreetingLanguages({
  refused,
  ...props
}: {
  id: string
  texts: Greetings
  refused: ChatField | null
  detail?: string
  disabled?: boolean
  onChange: (texts: Greetings) => void
}) {
  const { t } = useLingui()
  return (
    <TextLanguages
      {...props}
      title={<Trans>Greeting by language</Trans>}
      hint={<Trans>Visitors whose language is not listed here see the greeting above.</Trans>}
      label={t`Greeting`}
      missing={<Trans>Write a greeting or remove this language.</Trans>}
      refused={refused?.startsWith(FIELD) ? refused.slice(FIELD.length) : undefined}
    />
  )
}
