import type { components } from "@/lib/schema.gen"
import { appChannelInput, appForm, type AppForm } from "@/features/settings/products/appForm"
import { parseSettings } from "@/features/settings/products/channelQueries"
import { chatChannelInput, chatForm, type ChatForm } from "@/features/settings/products/chatForm"
import { emailForm, emailInput, type EmailForm } from "@/features/settings/products/emailForm"
import { sesHost } from "@/features/settings/products/sesRegions"
import type { Kind } from "@/features/setup/kinds"

type ChannelCreate = components["schemas"]["ChannelCreate"]

export type ReplyMethod = "ses" | "smtp" | "none"

export type ChannelDraft = {
  chat: ChatForm
  app: AppForm
  email: EmailForm
  method: ReplyMethod
  region: string
  name: string
  settings: string
}

export function channelDraft(): ChannelDraft {
  return {
    chat: { ...chatForm(), allowAnonymous: true },
    app: appForm(),
    email: emailForm(),
    method: "smtp",
    region: "",
    name: "",
    settings: "{}",
  }
}

function replyForm({ email, method, region }: ChannelDraft): EmailForm {
  if (method === "smtp") return { ...email, sesTenant: "", sesSet: "" }
  if (method === "ses") return { ...email, host: region ? sesHost(region) : "", port: "", tls: "starttls" }
  return { ...emailForm(), address: email.address }
}

export function channelBody(
  kind: Kind,
  d: ChannelDraft,
  names: { product: string; kind: string }
): ChannelCreate | null {
  if (kind === "api") {
    const settings = parseSettings(d.settings)
    return d.name.trim() && settings ? { kind, name: d.name.trim(), settings } : null
  }
  if (kind === "app") {
    const app = appChannelInput(d.app)
    return app && { kind, name: names.kind, app }
  }
  if (kind === "email") {
    const { email, method } = d
    const ready =
      !!email.address.trim() &&
      (method === "none" ||
        (method === "ses" ? !!d.region && !!email.username.trim() && !!email.password : !!email.host.trim()))
    return ready ? { kind, name: names.product || names.kind, email: emailInput(replyForm(d)) } : null
  }
  const chat = chatChannelInput(d.chat)
  if (!chat.ok || (kind === "docs" && !d.name.trim())) return null
  return { kind: "chat", name: kind === "docs" ? d.name.trim() : names.kind, chat: chat.value }
}
