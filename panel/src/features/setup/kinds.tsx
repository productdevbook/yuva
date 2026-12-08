import { useLingui } from "@lingui/react/macro"
import { BookOpenIcon, HashIcon, MailIcon, MessageCircleIcon, SmartphoneIcon } from "lucide-react"

export const KINDS = ["chat", "email", "app", "docs", "api"] as const

export type Kind = (typeof KINDS)[number]

export function kindOf(value: string | undefined): Kind | undefined {
  return KINDS.find((k) => k === value)
}

export function KindIcon({ kind }: { kind: Kind }) {
  const Icon = { chat: MessageCircleIcon, email: MailIcon, app: SmartphoneIcon, docs: BookOpenIcon, api: HashIcon }[
    kind
  ]
  return <Icon />
}

export function useKindText(): Record<Kind, [title: string, hint: string]> {
  const { t } = useLingui()
  return {
    chat: [t`Website chat`, t`A chat bubble on your site, from one line of HTML`],
    email: [t`E-mail`, t`Mail to your support address, answered from it`],
    app: [t`Mobile app`, t`Help and feedback inside your iOS or Android app`],
    docs: [t`Documentation site`, t`“Was this page helpful?”, feedback and discussions on your docs`],
    api: [t`API channel`, t`Your own code writes the conversations through the API`],
  }
}
