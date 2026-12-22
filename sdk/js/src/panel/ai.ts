import type { MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import type { ClientInbox, ClientMessage } from "../client/api"
import type { AiChoice } from "../types"
import { el, textButton } from "./helpers"

type Translate = (descriptor: MessageDescriptor) => string

export const aiLabel = (t: Translate): HTMLElement => el("span", "ai", t(msg`AI`))

export function spokenName({ name = "", ai }: ClientMessage["author"], t: Translate): string {
  return ai ? `${name} (${t(msg`AI`)})`.trim() : name
}

export function aiIntro(
  { ask_consent, privacy_url }: NonNullable<ClientInbox["ai"]>,
  choice: AiChoice | null,
  t: Translate,
  busy: boolean,
  choose: (choice: AiChoice) => void
): Node[] {
  const line = el("p", "", t(msg`An AI agent answers first.`))
  line.id = "yuva-ai"
  if (privacy_url && /^https?:/i.test(privacy_url)) {
    const link = el("a", "", t(msg`Privacy policy`))
    link.href = privacy_url
    link.target = "_blank"
    link.rel = "noopener noreferrer"
    line.append(" ", link)
  }
  if (!ask_consent) return [line]
  const choices = el("div", "ai-choices")
  const option = (value: AiChoice, label: string) => {
    const button = textButton(label, "quiet", () => choose(value))
    button.setAttribute("aria-pressed", String(choice === value))
    button.disabled = busy
    return button
  }
  choices.append(option("agent", t(msg`Ask the AI agent`)), option("person", t(msg`Talk to a person`)))
  return [line, choices]
}
