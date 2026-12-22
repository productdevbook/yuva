import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { ApiError } = await import("@/lib/api")
const { keys } = await import("@/lib/keys")
const { SessionProvider } = await import("@/lib/session")
const { GreetingField, PreChatFields } = await import("@/features/settings/products/ChatFields")
const { ChatFacts } = await import("@/features/settings/products/ChatFacts")
const { ChatSettings } = await import("@/features/settings/products/ChatSettings")
const { chatChannelInput, chatErrorField, chatForm } = await import("@/features/settings/products/chatForm")
const { changes, draftOf, problems } = await import("@/features/settings/products/draft")
const { GreetingLanguages } = await import("@/features/settings/products/GreetingLanguages")

const ws = "ws_1"
const chat = {
  public_key: "pk_1",
  allowed_origins: ["https://www.example.com"],
  allow_anonymous: true,
  ask_email_offline: false,
  greeting: "",
  greeting_translations: {},
  launcher: { position: "right" },
  discussions: "off",
  announce_updates: false,
  reply_preview: false,
  reply_sound: true,
  pre_chat: { name: "optional", email: "required", timing: "after_first_message" },
} as const
const channel = { id: "ch_1", inbox_id: "in_1", kind: "chat", name: "Website", chat }
const saved = chatForm(chat as never)

async function render(child: unknown, { role = "owner", channels = [channel] as unknown[] } = {}) {
  const membership = { member_id: "mb_1", role, workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(keys.inboxes(ws), [{ id: "in_1", name: "Acme" }])
  qc.setQueryData(keys.channels(ws, "in_1"), channels)
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(
        QueryClientProvider,
        { client: qc },
        h(
          SessionProvider as never,
          { me: { memberships: [membership] }, membership, onSwitch: () => {} },
          child as never
        )
      )
    )
  const { error, html } = await renderComponent(view, { route: "/settings" })
  qc.clear()
  assert.equal(error, undefined)
  return html
}

const page = (options?: Parameters<typeof render>[1]) => render(h(ChatSettings, { channel } as never), options)
const control = (html: string, id: string) => html.match(new RegExp(`<[^>]* id="${id}"[^>]*>`))?.[0] ?? ""

test("the transcript setting is on by default and sent only when it changes", () => {
  const stored = { ...chat, transcript: true }
  const sent = (transcript: boolean) => {
    const input = chatChannelInput({ ...chatForm(stored as never), transcript }, stored as never)
    assert.ok(input.ok)
    return input.value.transcript
  }
  assert.equal(chatForm().transcript, true)
  assert.equal(sent(true), undefined)
  assert.equal(sent(false), false)
})

test("only the changed notification and pre-chat settings are sent, so another member's change is kept", () => {
  const sent = (draft: object) => {
    const input = chatChannelInput({ ...saved, ...draft }, chat as never)
    assert.ok(input.ok)
    const { pre_chat, reply_preview, reply_sound } = input.value
    return JSON.parse(JSON.stringify({ pre_chat, reply_preview, reply_sound }))
  }
  assert.deepEqual(sent({ greeting: "Hello" }), {})
  assert.deepEqual(sent({ origins: "https://www.example.com\nhttps://app.example.com" }), {})
  assert.deepEqual(sent({ replyPreview: true }), { reply_preview: true })
  assert.deepEqual(sent({ replySound: false }), { reply_sound: false })
  assert.deepEqual(sent({ askEmail: "off" }), { pre_chat: { ...chat.pre_chat, email: "off" } })
})

test("a new channel starts with the defaults of the API", () => {
  const input = chatChannelInput({ ...chatForm(), origins: "https://www.example.com" })
  assert.ok(input.ok)
  assert.deepEqual(input.value.pre_chat, { name: "off", email: "off", timing: "before_first_message" })
  assert.equal(input.value.reply_preview, true)
  assert.equal(input.value.reply_sound, false)
})

test("a refused setting is found by the field the server names", () => {
  const field = (detail: string, status = 400) =>
    chatErrorField(new ApiError(status, { code: "validation_failed", detail }))
  assert.equal(field("chat.pre_chat.name must be off, optional or required"), "pre_chat.name")
  assert.equal(field("chat.pre_chat.email must be off, optional or required"), "pre_chat.email")
  assert.equal(field("chat.pre_chat.timing must be before_first_message or after_first_message"), "pre_chat.timing")
  assert.equal(field("chat.pre_chat.name must be off, optional or required", 403), null)
})

test("the server's words show at the refused field only", async () => {
  const detail = "chat.pre_chat.email must be off, optional or required"
  const html = await render(
    h(PreChatFields, { f: saved, set: () => {}, refused: "pre_chat.email", detail, noEmailChannel: false } as never)
  )
  const [before, after] = html.split('id="chat-ask-email-field"')
  assert.doesNotMatch(before!, /role="alert"/)
  assert.equal(after!.match(/role="alert"/g)?.length, 1)
  assert.ok(after!.indexOf(detail) < after!.indexOf('id="chat-ask-when"'))
})

test("a refused greeting says why", async () => {
  const field = (detail: string) =>
    render(h(GreetingField, { f: saved, set: () => {}, refused: true, detail } as never))
  const translated = await field("chat.greeting is required when greeting_translations is set")
  assert.match(translated, /This greeting has translations, so it cannot be empty\./)
  assert.doesNotMatch(translated, /Use at most 500 characters\./)
  assert.match(await field("chat.greeting must be at most 500 characters"), /Use at most 500 characters\./)
})

test("when to ask waits until something is asked", async () => {
  const fields = (f: object) =>
    render(h(PreChatFields, { f: { ...saved, ...f }, set: () => {}, refused: null, noEmailChannel: false } as never))
  assert.doesNotMatch(control(await fields({}), "chat-ask-when"), / disabled=""/)
  assert.match(control(await fields({ askName: "off", askEmail: "off" }), "chat-ask-when"), / disabled=""/)
})

test("the note about a missing e-mail channel shows while an address is asked", async () => {
  const note = /Add an e-mail channel so replies can reach this address\./
  assert.match(await page(), note)
  assert.doesNotMatch(await page({ channels: [channel, { id: "ch_2", inbox_id: "in_1", kind: "email" }] }), note)
  const silent = { ...saved, askEmail: "off", askEmailOffline: false }
  assert.doesNotMatch(
    await render(h(PreChatFields, { f: silent, set: () => {}, refused: null, noEmailChannel: true } as never)),
    note
  )
})

test("the cards show what is stored", async () => {
  const html = await page()
  assert.match(html, /Ask for name.*Optional.*Ask for e-mail.*Required.*When to ask.*After the first message/s)
  assert.doesNotMatch(control(html, "chat-reply-preview"), / checked=""/)
  assert.match(control(html, "chat-reply-sound"), / checked=""/)
})

test("an agent reads the settings as values, with nothing to fill in or save", async () => {
  const html = await render(h(ChatFacts, { channel: { ...channel, chat: translated } } as never), { role: "agent" })
  assert.doesNotMatch(html, /<(?:input|textarea|select|button)\b|disabled/)
  assert.match(html, /Website addresses.*https:\/\/www\.example\.com/s)
  assert.match(html, /Ask for name.*Optional.*Ask for e-mail.*Required.*When to ask.*After the first message/s)
  assert.match(html, /Show a preview of new replies.*?No.*?Play a sound for new replies.*?Yes/s)
  assert.match(html, /Greeting.*Hello.*Turkish.*Merhaba/s)
  assert.match(html, /Owners and admins change this setting\./)
})

const translated = { ...chat, greeting: "Hello", greeting_translations: { tr: "Merhaba", "pt-br": "Olá" } }

test("greetings by language are sent only when they changed, and removing the last one clears them", () => {
  const sent = (draft: object, stored: object = translated) => {
    const input = chatChannelInput({ ...chatForm(stored as never), ...draft }, stored as never)
    assert.ok(input.ok)
    return input.value.greeting_translations
  }
  assert.equal(sent({ greeting: "Hi" }), undefined)
  assert.equal(sent({ greetings: { "pt-br": "Olá", tr: " Merhaba " } }), undefined)
  assert.deepEqual(sent({ greetings: { tr: "Merhaba", "pt-br": "Olá", de: " Hallo " } }), {
    de: "Hallo",
    "pt-br": "Olá",
    tr: "Merhaba",
  })
  assert.deepEqual(sent({ greetings: {} }), {})
})

const look = { logo_url: "https://www.example.com/logo.png", greeting: "Hello" }
const branding = { ...look, greeting_translations: { tr: "Selam" } }
const inboxWith = (b: object) =>
  ({
    id: "in_1",
    name: "Acme",
    description: "",
    languages: [],
    branding: b,
    business_hours: { enabled: false, intervals: [] },
    feedback_categories: [],
  }) as never

test("saving the product's greetings keeps its color and logo", () => {
  const body = (b: object, draft: object) =>
    JSON.parse(JSON.stringify(changes(inboxWith(b), { ...draftOf(inboxWith(b)), ...draft })))
  const colored = { ...branding, color: "#2563eb" }
  const kept = { ...look, color: "#2563eb" }
  assert.deepEqual(body(colored, {}), {})
  assert.deepEqual(body(colored, { greetings: { tr: "Merhaba" } }), {
    branding: { ...kept, greeting_translations: { tr: "Merhaba" } },
  })
  assert.deepEqual(body(colored, { greetings: {} }), { branding: { ...kept, greeting_translations: {} } })
  assert.deepEqual(body(colored, { color: "#000000" }), { branding: { ...kept, color: "#000000" } })
  assert.deepEqual(body(branding, { greeting: "Hi" }), {
    branding: { logo_url: branding.logo_url, greeting: "Hi" },
  })
})

test("an empty text, or texts without a greeting, cannot be saved", () => {
  const bad = (draft: object) => {
    const { greeting, greetings } = problems({ ...draftOf(inboxWith(branding)), ...draft })
    return { greeting, greetings }
  }
  assert.deepEqual(bad({}), { greeting: false, greetings: false })
  assert.deepEqual(bad({ greetings: { tr: "Selam", de: " " } }), { greeting: false, greetings: true })
  assert.deepEqual(bad({ greeting: " " }), { greeting: true, greetings: false })
  assert.deepEqual(bad({ greeting: "", greetings: {} }), { greeting: false, greetings: false })
})

test("a refused greeting text shows at its language", async () => {
  const detail = "branding.greeting_translations.pt-br must be plain text"
  const error = new ApiError(400, { code: "validation_failed", detail })
  const refused = chatErrorField(error, "branding")
  assert.equal(refused, "greeting_translations.pt-br")
  assert.equal(chatErrorField(error), null)
  const html = await render(
    h(GreetingLanguages, {
      id: "g",
      texts: { "pt-br": "Olá", tr: "Selam" },
      refused,
      detail,
      onChange: () => {},
    } as never)
  )
  const [before, after] = html.split('id="g-pt-br"')
  assert.doesNotMatch(before!, /role="alert"/)
  assert.equal(after!.match(/role="alert"/g)?.length, 1)
  assert.ok(after!.indexOf(detail) < after!.indexOf('id="g-tr"'))
})

test("agents see the greetings by language and cannot add or remove one", async () => {
  const show = (disabled: boolean, texts: object) =>
    render(h(GreetingLanguages, { id: "g", texts, refused: null, disabled, onChange: () => {} } as never))
  const [owner, agent] = [await show(false, { tr: "Selam" }), await show(true, { tr: "Selam" })]
  assert.match(owner, /aria-label="Remove Turkish"/)
  assert.match(owner, /aria-label="Add a language"/)
  assert.match(control(agent, "g-tr"), / disabled=""/)
  assert.doesNotMatch(agent, /Remove Turkish|Add a language/)
  assert.doesNotMatch(await show(true, {}), /Greeting by language/)
})
