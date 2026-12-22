import { afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test"
import { YuvaClient } from "../src/client/client"
import { define, YuvaChatElement } from "../src/element"
import { directionOf, resolveLocale } from "../src/i18n"
import { matchesPath } from "../src/panel/proactive"
import type {
  ClientConversation,
  ClientConversationCreated,
  ClientHelpArticle,
  ClientInbox,
  ClientMailingLists,
  ClientMessage,
  ClientRealtimeMessage,
  ClientSession,
  Discussion,
} from "../src/client/api"

let loads = 0

beforeAll(() => {
  YuvaChatElement.loadPanel = () => {
    loads++
    return import("../src/yuva-chat")
  }
  YuvaChatElement.loadProactive = () => import("../src/panel/proactive")
  define()
})

afterEach(() => {
  document.body.replaceChildren()
  sessionStorage.clear()
  loads = 0
})

function mount(attributes: Record<string, string>): YuvaChatElement {
  const element = document.createElement("yuva-chat") as YuvaChatElement
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value)
  document.body.append(element)
  return element
}

const shadow = (element: YuvaChatElement) => element.shadowRoot!
const panel = (element: YuvaChatElement) => shadow(element).querySelector<HTMLElement>(".panel")!
const launcher = (element: YuvaChatElement) => shadow(element).querySelector<HTMLButtonElement>(".launcher")
const compose = async (element: YuvaChatElement) => {
  await until(() => panel(element).querySelector(".home .primary") !== null)
  panel(element).querySelector<HTMLButtonElement>(".home .primary")!.click()
  await until(() => panel(element).querySelector("textarea") !== null)
}
const until = async (condition: () => boolean) => {
  for (let i = 0; i < 50 && !condition(); i++) await new Promise((resolve) => setTimeout(resolve, 5))
}

describe("<yuva-chat> launcher", () => {
  test("renders a closed launcher without loading the panel", () => {
    const element = mount({ locale: "en" })
    expect(launcher(element)?.getAttribute("aria-label")).toBe("Open chat")
    expect(launcher(element)?.getAttribute("aria-expanded")).toBe("false")
    expect(panel(element).hidden).toBe(true)
    expect(loads).toBe(0)
  })

  test("opens and closes, loading the panel once", async () => {
    let opened = 0
    const count = () => opened++
    document.addEventListener("yuva-open", count)
    const element = mount({ locale: "en" })
    launcher(element)!.click()
    await until(() => !panel(element).hidden)
    expect(element.isOpen).toBe(true)
    expect(panel(element).querySelector(".title")?.textContent).toBe("Messages")
    expect(launcher(element)?.getAttribute("aria-label")).toBe("Close chat")

    panel(element).querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click()
    expect(element.isOpen).toBe(false)
    expect(panel(element).hidden).toBe(true)

    await element.open()
    expect(panel(element).hidden).toBe(false)
    expect(loads).toBe(1)
    expect(opened).toBe(2)
    document.removeEventListener("yuva-open", count)
  })

  test("translates to Turkish and follows locale changes", async () => {
    const element = mount({ locale: "tr-TR" })
    expect(launcher(element)?.getAttribute("aria-label")).toBe("Sohbeti aç")
    await element.open()
    expect(panel(element).querySelector(".title")?.textContent).toBe("Mesajlar")

    element.setAttribute("locale", "en")
    await until(() => panel(element).querySelector(".title")?.textContent === "Messages")
    expect(panel(element).querySelector(".title")?.textContent).toBe("Messages")
    expect(launcher(element)?.getAttribute("aria-label")).toBe("Close chat")
  })

  test("closes on Escape", async () => {
    const element = mount({ locale: "en" })
    await element.open()
    panel(element).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
    expect(element.isOpen).toBe(false)
  })
})

describe("<yuva-chat> embedded", () => {
  test("shows the panel without a launcher or close button", async () => {
    const element = mount({ layout: "embedded", locale: "tr" })
    await until(() => !panel(element).hidden)
    expect(launcher(element)).toBeNull()
    expect(panel(element).querySelector('button[aria-label="Kapat"]')).toBeNull()
    await until(() => panel(element).querySelector(".empty") !== null)
    expect(panel(element).querySelector(".empty")?.textContent).toBe("Sohbet şu anda kullanılamıyor.")
    element.close()
    expect(panel(element).hidden).toBe(false)
  })
})

describe("locale", () => {
  test("resolves to a supported locale", () => {
    expect(resolveLocale("tr-TR")).toBe("tr")
    expect(resolveLocale("de-DE")).toBe("de")
    expect(resolveLocale("fa", "tr")).toBe("tr")
    expect(resolveLocale("fa", null)).toBe("en")
  })

  test("matches regional and script tags to catalogs", () => {
    expect(resolveLocale("pt-BR")).toBe("pt-br")
    expect(resolveLocale("pt_PT")).toBe("pt-pt")
    expect(resolveLocale("pt")).toBe("pt-br")
    expect(resolveLocale("zh-TW")).toBe("zh-hant")
    expect(resolveLocale("zh-Hant-HK")).toBe("zh-hant")
    expect(resolveLocale("zh-CN")).toBe("zh-hans")
    expect(resolveLocale("zh")).toBe("zh-hans")
    expect(resolveLocale("iw")).toBe("he")
    expect(resolveLocale("no")).toBe("nb")
    expect(resolveLocale("es-MX")).toBe("es-mx")
    expect(resolveLocale("es-419")).toBe("es-mx")
    expect(resolveLocale("es-ES")).toBe("es")
    expect(resolveLocale("fr-CA")).toBe("fr-ca")
    expect(resolveLocale("fr-BE")).toBe("fr")
  })

  test("knows text direction", () => {
    expect(directionOf("ar-EG")).toBe("rtl")
    expect(directionOf("tr")).toBe("ltr")
    expect(directionOf("he")).toBe("rtl")
    expect(directionOf("ur")).toBe("rtl")
    expect(directionOf("zh-hant")).toBe("ltr")
  })
})

describe("<yuva-chat> realtime", () => {
  const sockets: FakeSocket[] = []

  class FakeSocket {
    readyState = 0
    onmessage: ((event: { data: string }) => void) | null = null
    onclose: ((event: { code: number }) => void) | null = null
    constructor(readonly url: URL | string) {
      sockets.push(this)
    }
    receive(message: ClientRealtimeMessage): void {
      this.readyState = 1
      this.onmessage?.({ data: JSON.stringify(message) })
    }
    close(): void {
      this.readyState = 3
    }
  }

  const at = "2026-10-13T10:00:00Z"
  const inbox: ClientInbox = {
    id: "i1",
    name: "Support",
    branding: {},
    default_locale: "en",
    timezone: "UTC",
    mode: "live",
    business_hours: { enabled: false, intervals: [] },
    open_now: true,
    chat: {
      greeting: "Hi",
      launcher_position: "right",
      ask_email_offline: false,
      allow_anonymous: true,
      discussions: "off",
    },
    feedback_categories: [],
    feedback_category_items: [],
    ask_for_rating: false,
    attachments: { max_bytes: 2 * 1024 * 1024, types: ["image/*", "application/pdf"] },
  }
  const session: ClientSession = {
    token: "t1",
    expires_at: "2099-01-01T00:00:00Z",
    visitor_id: "v1",
    contact: { id: "k1", name: "Visitor", identified: false },
    inbox,
  }
  const message = (id: string, body: string, type: "contact" | "member", client_id?: string): ClientMessage => ({
    id,
    conversation_id: "c1",
    direction: type === "contact" ? "in" : "out",
    author: { type, name: type === "member" ? "Ada" : undefined },
    body,
    client_id,
    attachments: [],
    created_at: at,
  })

  let realFetch: typeof fetch
  let realSocket: typeof WebSocket

  beforeAll(() => {
    realFetch = globalThis.fetch
    realSocket = globalThis.WebSocket
  })

  afterEach(() => {
    globalThis.fetch = realFetch
    globalThis.WebSocket = realSocket
    sockets.length = 0
    localStorage.clear()
  })

  test("opens the realtime socket once the first message creates the session", async () => {
    localStorage.clear()
    const requests: string[] = []
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      const route = `${init?.method ?? "GET"} ${url.pathname}`
      requests.push(route)
      const reply = (status: number, body: unknown) =>
        new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
      switch (route) {
        case "GET /client/v1/channels/pk_test":
          return reply(200, inbox)
        case "POST /client/v1/session":
          return reply(201, session)
        case "GET /client/v1/conversations":
          return reply(200, { items: [] })
        case "POST /client/v1/conversations": {
          const { client_id } = JSON.parse(String(init?.body)) as { client_id: string }
          const created: ClientConversationCreated = {
            conversation: {
              id: "c1",
              kind: "conversation",
              subject: "Hello",
              status: "open",
              unread: false,
              can_rate: false,
              created_at: at,
            },
            message: message("m1", "Hello", "contact", client_id),
          }
          return reply(201, created)
        }
        default:
          return reply(204, {})
      }
    }) as typeof fetch
    globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket

    const element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale: "en" })
    const textarea = () => panel(element).querySelector<HTMLTextAreaElement>("textarea")
    await compose(element)
    expect(requests).not.toContain("POST /client/v1/session")
    expect(sockets).toHaveLength(0)

    textarea()!.value = "Hello"
    textarea()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
    await until(() => requests.includes("POST /client/v1/conversations") && sockets.length > 0)
    expect(sockets).toHaveLength(1)
    expect(String(sockets[0]?.url)).toBe("ws://yuva.test/client/v1/realtime?locale=en")

    sockets[0]!.receive({ type: "ready", last_event_id: 0 })
    sockets[0]!.receive({
      id: 1,
      type: "message.created",
      conversation_id: "c1",
      created_at: at,
      data: message("m2", "A reply from Ada", "member"),
    })
    await until(() => panel(element).textContent?.includes("A reply from Ada") ?? false)
    expect(panel(element).textContent).toContain("A reply from Ada")
    expect(sockets).toHaveLength(1)

    sockets[0]!.receive({
      id: 2,
      type: "message.redacted",
      conversation_id: "c1",
      created_at: at,
      data: { ...message("m2", "", "member"), redacted: true },
    })
    await until(() => panel(element).textContent?.includes("This message was removed") ?? false)
    const bubbles = [...panel(element).querySelectorAll(".bubble")].map((b) => b.textContent)
    expect(bubbles).not.toContain("A reply from Ada")
    expect(panel(element).querySelectorAll(".bubble.removed")).toHaveLength(1)
  })

  test("the first message sends the page it starts on, without query and fragment", async () => {
    const window = globalThis as unknown as { happyDOM: { setURL(url: string): void } }
    const previousURL = location.href
    const previousTitle = document.title
    window.happyDOM.setURL("https://shop.example.com/pricing/pro?plan=team&utm_source=x#faq")
    document.title = `  ${"Pricing ".repeat(50)}  `
    const sent: Record<string, unknown>[] = []
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
      const reply = (status: number, body: unknown) =>
        new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
      switch (route) {
        case "GET /client/v1/channels/pk_test":
          return reply(200, inbox)
        case "POST /client/v1/session":
          return reply(201, session)
        case "GET /client/v1/conversations":
          return reply(200, { items: [] })
        case "POST /client/v1/conversations": {
          const body = JSON.parse(String(init?.body)) as Record<string, unknown>
          sent.push(body)
          const created: ClientConversationCreated = {
            conversation: {
              id: "c1",
              kind: "conversation",
              subject: "Hello",
              status: "open",
              unread: false,
              can_rate: false,
              created_at: at,
            },
            message: message("m1", "Hello", "contact", String(body.client_id)),
          }
          return reply(201, created)
        }
        default:
          return reply(204, {})
      }
    }) as typeof fetch
    globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket

    try {
      const element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale: "en" })
      const textarea = () => panel(element).querySelector<HTMLTextAreaElement>("textarea")
      await compose(element)
      textarea()!.value = "Hello"
      textarea()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
      await until(() => sent.length > 0)

      expect(sent).toHaveLength(1)
      expect(sent[0]?.page_url).toBe("https://shop.example.com/pricing/pro")
      expect(sent[0]?.page_title).toBe("Pricing ".repeat(50).trim().slice(0, 300).trim())
      expect(String(sent[0]?.page_title).length).toBeLessThanOrEqual(300)
    } finally {
      window.happyDOM.setURL(previousURL)
      document.title = previousTitle
    }
  })

  test("client-info changed on a running chat decides whether the next message names the page", async () => {
    const window = globalThis as unknown as { happyDOM: { setURL(url: string): void } }
    const previousURL = location.href
    window.happyDOM.setURL("https://shop.example.com/pricing")
    const sent: Record<string, unknown>[] = []
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
      const reply = (status: number, body: unknown) =>
        new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
      if (route === "GET /client/v1/channels/pk_test") return reply(200, inbox)
      if (route === "POST /client/v1/session") return reply(201, session)
      if (route === "GET /client/v1/conversations") return reply(200, { items: [] })
      if (!/^POST .*\/(conversations|messages)$/.test(route)) return reply(204, {})
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      sent.push(body)
      const stored = message(`m${sent.length}`, String(body.body), "contact", String(body.client_id))
      if (route.endsWith("/messages")) return reply(201, stored)
      const conversation: ClientConversation = {
        id: "c1",
        kind: "conversation",
        subject: "Hello",
        status: "open",
        unread: false,
        can_rate: false,
        created_at: at,
      }
      return reply(201, { conversation, message: stored })
    }) as typeof fetch
    globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket

    try {
      const element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale: "en" })
      await compose(element)
      const send = async (text: string) => {
        const textarea = panel(element).querySelector<HTMLTextAreaElement>("textarea")!
        const count = sent.length
        textarea.value = text
        textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
        await until(() => sent.length > count && !panel(element).textContent?.includes("Sending"))
        return sent.at(-1)!
      }
      await send("Hello")
      expect((await send("With the page")).page_url).toBe("https://shop.example.com/pricing")
      element.setAttribute("client-info", "off")
      await new Promise((resolve) => setTimeout(resolve, 20))
      const bare = await send("Without")
      expect(bare.body).toBe("Without")
      expect(bare).not.toHaveProperty("page_url")
      expect(bare).not.toHaveProperty("page_title")
      element.removeAttribute("client-info")
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect((await send("Again")).page_url).toBe("https://shop.example.com/pricing")
    } finally {
      window.happyDOM.setURL(previousURL)
    }
  })

  describe("language", () => {
    const greetings: Record<string, string> = { tr: "Merhaba", de: "Hallo" }
    let asked: string[] = []

    function serve(signedIn: boolean): void {
      asked = []
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
        const language = new Headers(init?.headers).get("accept-language") ?? "none"
        asked.push(`${route} ${language}`)
        const greeted = { ...inbox, chat: { ...inbox.chat, greeting: greetings[language] ?? "Hi" } }
        await new Promise((resolve) => setTimeout(resolve, 5))
        const reply = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
        if (route === "GET /client/v1/channels/pk_test") return reply(200, greeted)
        if (route === "GET /client/v1/session") return reply(200, { ...session, token: undefined, inbox: greeted })
        if (route === "GET /client/v1/conversations") return reply(200, { items: [] })
        return reply(204, {})
      }) as typeof fetch
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
      const stored = { visitor_id: "v1", session: { token: "t1", expires_at: session.expires_at, sub: null } }
      localStorage.setItem("yuva:pk_test", JSON.stringify(signedIn ? stored : {}))
    }

    const chat = (locale: string) =>
      mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale })
    const greeting = (element: YuvaChatElement) => panel(element).querySelector(".bubble.greeting")?.textContent

    test("changing the locale attribute shows the matching greeting", async () => {
      serve(false)
      const element = chat("tr-TR")
      await compose(element)
      expect(greeting(element)).toBe("Merhaba")
      element.setAttribute("locale", "de")
      await until(() => greeting(element) === "Hallo")
      expect(greeting(element)).toBe("Hallo")
      element.setAttribute("locale", "en")
      await until(() => greeting(element) === "Hi")
      expect(greeting(element)).toBe("Hi")
      expect(sockets).toHaveLength(0)
    })

    test("a session follows the locale over HTTP and the WebSocket", async () => {
      serve(true)
      const element = chat("tr")
      await compose(element)
      await until(() => sockets.length > 0)
      expect(asked).toContain("GET /client/v1/session tr")
      expect(greeting(element)).toBe("Merhaba")
      element.setAttribute("locale", "de")
      await until(() => greeting(element) === "Hallo")
      expect(greeting(element)).toBe("Hallo")
      expect(sockets.map(({ url }) => new URL(url).searchParams.get("locale"))).toEqual(["tr", "de"])
    })

    test("a locale set while the chat loads wins", async () => {
      for (const signedIn of [false, true]) {
        serve(signedIn)
        const element = chat("tr")
        await until(() => asked.length > 0)
        element.setAttribute("locale", "de")
        await compose(element)
        await until(() => greeting(element) === "Hallo")
        expect(greeting(element)).toBe("Hallo")
        element.remove()
        sessionStorage.clear()
      }
    })

    test("the closed launcher asks for the channel in its language", async () => {
      serve(false)
      mount({ channel: "pk_test", server: "http://yuva.test", locale: "tr" })
      for (let i = 0; i < 100 && asked.length === 0; i++) await new Promise((resolve) => setTimeout(resolve, 20))
      expect(asked).toEqual(["GET /client/v1/channels/pk_test tr"])
    })
  })

  describe("status line", () => {
    const incident = (id: string, impact: "none" | "minor" | "major" | "critical", updated_at = at) => ({
      id,
      kind: "incident" as const,
      title: `Incident ${id}`,
      impact,
      state: "investigating" as const,
      updated_at,
      url: `https://status.example.com/incidents/${id}`,
    })
    const withStatus = (open: ReturnType<typeof incident>[]): ClientInbox => ({
      ...inbox,
      status: { url: "https://status.example.com", state: "degraded", open },
    })

    async function connected(first: ClientInbox): Promise<YuvaChatElement> {
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
        const reply = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
        if (route === "GET /client/v1/channels/pk_test") return reply(200, first)
        if (route === "POST /client/v1/session") return reply(201, { ...session, inbox: first })
        if (route === "GET /client/v1/session") return reply(200, { ...session, token: undefined, inbox: first })
        if (route === "GET /client/v1/conversations") return reply(200, { items: [] })
        return reply(204, {})
      }) as typeof fetch
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
      const stored = JSON.parse(localStorage.getItem("yuva:pk_test") ?? "{}")
      localStorage.setItem(
        "yuva:pk_test",
        JSON.stringify({
          ...stored,
          visitor_id: "v1",
          session: { token: "t1", expires_at: session.expires_at, sub: null },
        })
      )
      const element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale: "en" })
      await until(() => panel(element).querySelector(".home") !== null)
      return element
    }

    const notice = (element: YuvaChatElement) => panel(element).querySelector<HTMLElement>(".notice")
    const noticeText = (element: YuvaChatElement) => notice(element)?.textContent ?? ""

    test("shows the worst open incident with its state in words and a safe link", async () => {
      const element = await connected(withStatus([incident("a", "minor"), incident("b", "critical")]))
      expect(notice(element)?.hidden).toBe(false)
      expect(noticeText(element)).toContain("Investigating")
      expect(noticeText(element)).toContain("Incident b")
      const link = notice(element)!.querySelector("a")!
      expect(link.href).toBe("https://status.example.com/incidents/b")
      expect(link.target).toBe("_blank")
      expect(link.rel).toContain("noopener")
    })

    test("is absent without a status or without open incidents", async () => {
      const element = await connected(inbox)
      expect(notice(element)?.hidden ?? true).toBe(true)
      const empty = await connected(withStatus([]))
      expect(notice(empty)?.hidden ?? true).toBe(true)
    })

    test("dismissal hides it until a new update and is remembered", async () => {
      const element = await connected(withStatus([incident("a", "major")]))
      notice(element)!.querySelector<HTMLButtonElement>("button")!.click()
      expect(notice(element)?.hidden).toBe(true)
      expect(JSON.parse(localStorage.getItem("yuva:pk_test")!).dismissed_status).toEqual({ a: at })

      document.body.replaceChildren()
      const again = await connected(withStatus([incident("a", "major")]))
      expect(notice(again)?.hidden).toBe(true)

      sockets.at(-1)!.receive({
        type: "inbox.updated",
        created_at: at,
        data: withStatus([incident("a", "major", "2026-10-13T11:00:00Z")]),
      })
      await until(() => notice(again)?.hidden === false)
      expect(noticeText(again)).toContain("Incident a")
    })

    test("follows inbox.updated and forgets dismissals when the incident closes", async () => {
      const element = await connected(inbox)
      await until(() => sockets.length > 0)
      const live = sockets.at(-1)!
      live.receive({ type: "inbox.updated", created_at: at, data: withStatus([incident("a", "minor")]) })
      await until(() => notice(element)?.hidden === false)
      expect(noticeText(element)).toContain("Incident a")

      notice(element)!.querySelector<HTMLButtonElement>("button")!.click()
      expect(notice(element)?.hidden).toBe(true)

      live.receive({ type: "inbox.updated", created_at: at, data: withStatus([]) })
      await until(() => JSON.parse(localStorage.getItem("yuva:pk_test")!).dismissed_status === undefined)
      expect(notice(element)?.hidden).toBe(true)
      expect(JSON.parse(localStorage.getItem("yuva:pk_test")!).dismissed_status).toBeUndefined()
    })
  })
  describe("away line", () => {
    const zone = process.env.TZ
    let settings = inbox
    let asked = 0

    beforeEach(() => {
      asked = 0
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
        if (route !== "GET /client/v1/channels/pk_test") return new Response(null, { status: 204 })
        asked++
        return new Response(JSON.stringify(settings), { headers: { "content-type": "application/json" } })
      }) as typeof fetch
    })

    afterEach(() => {
      document.body.replaceChildren()
      setSystemTime()
      if (zone === undefined) delete process.env.TZ
      else process.env.TZ = zone
    })

    const closed = (opens_at?: string, mode: ClientInbox["mode"] = "live"): ClientInbox => ({
      ...inbox,
      mode,
      open_now: false,
      opens_at,
    })
    const plain = (text: string | null | undefined) => text?.replace(/\s/g, " ")
    const onHome = (element: YuvaChatElement) => plain(panel(element).querySelector(".hero .hint")?.textContent)
    const inHeader = (element: YuvaChatElement) => plain(panel(element).querySelector(".header .status")?.textContent)
    const within = async (condition: () => boolean) => {
      for (let i = 0; i < 200 && !condition(); i++) await new Promise((resolve) => setTimeout(resolve, 5))
    }

    async function shown(now: string, next: ClientInbox, locale = "en"): Promise<YuvaChatElement> {
      document.body.replaceChildren()
      sessionStorage.clear()
      setSystemTime(new Date(now))
      settings = next
      const element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale })
      await until(() => panel(element).querySelector(".home") !== null)
      return element
    }

    async function both(now: string, next: ClientInbox, locale?: string): Promise<(string | undefined)[]> {
      const element = await shown(now, next, locale)
      const home = onHome(element)
      await compose(element)
      return [home, inHeader(element)]
    }

    test("names the day and time of the next opening on Home and in the thread header", async () => {
      process.env.TZ = "UTC"
      const now = "2027-04-21T18:30:00Z"
      const cases = [
        ["2027-04-21T20:00:00Z", "We're away. Back today at 8:00 PM"],
        ["2027-04-22T09:00:00Z", "We're away. Back tomorrow at 9:00 AM"],
        ["2027-04-23T09:00:00Z", "We're away. Back Friday at 9:00 AM"],
        ["2027-04-27T09:00:00Z", "We're away. Back Tuesday at 9:00 AM"],
        ["2027-04-28T09:00:00Z", "We're away. Back Apr 28 at 9:00 AM"],
        ["2028-01-03T09:00:00Z", "We're away. Back Jan 3, 2028 at 9:00 AM"],
      ]
      for (const [opens, line] of cases) expect(await both(now, closed(opens))).toEqual([line, line])
      const line = "We're away. Back tomorrow at 9:00 AM"
      expect(await both(now, closed("2027-04-22T09:00:00Z", "async"))).toEqual([line, line])
    })

    test("uses the visitor's language and time zone", async () => {
      process.env.TZ = "America/New_York"
      const next = closed("2027-04-22T03:00:00Z")
      const today = "We're away. Back today at 11:00 PM"
      expect(await both("2027-04-21T18:30:00Z", next)).toEqual([today, today])
      process.env.TZ = "Europe/Istanbul"
      const tomorrow = "Şu anda uzaktayız. Dönüş: yarın 06:00"
      expect(await both("2027-04-21T18:30:00Z", next, "tr")).toEqual([tomorrow, tomorrow])
      const weekday = "Wir sind nicht da. Am Montag um 09:00 zurück"
      expect(await both("2027-04-21T18:30:00Z", closed("2027-04-26T06:00:00Z"), "de")).toEqual([weekday, weekday])
    })

    test("keeps the plain text without a known opening", async () => {
      expect(await both("2027-04-21T18:30:00Z", closed())).toEqual([undefined, "We're away right now"])
      expect(await both("2027-04-21T18:30:00Z", inbox)).toEqual([undefined, "We're away right now"])
    })

    test("reads the settings again when the inbox opens", async () => {
      process.env.TZ = "UTC"
      const element = await shown("2027-04-22T08:59:59.950Z", closed("2027-04-22T09:00:00Z"))
      expect(onHome(element)).toBe("We're away. Back today at 9:00 AM")
      expect(asked).toBe(1)
      settings = { ...inbox, presence: { available: true, members: [{ name: "Ada", initials: "A" }] } }
      setSystemTime(new Date("2027-04-22T09:00:00.100Z"))
      await within(() => asked === 2 && onHome(element) === undefined)
      expect(asked).toBe(2)
      expect(onHome(element)).toBeUndefined()
      await compose(element)
      expect(inHeader(element)).toBe("Online")
    })

    test("says today instead of tomorrow once midnight passes, without a request", async () => {
      process.env.TZ = "UTC"
      const element = await shown("2027-04-21T23:59:59.950Z", closed("2027-04-22T09:00:00Z"))
      expect(onHome(element)).toBe("We're away. Back tomorrow at 9:00 AM")
      setSystemTime(new Date("2027-04-22T00:00:00.100Z"))
      await within(() => onHome(element) === "We're away. Back today at 9:00 AM")
      expect(onHome(element)).toBe("We're away. Back today at 9:00 AM")
      expect(asked).toBe(1)
    })

    test("a removed chat does not ask again", async () => {
      const element = await shown("2027-04-22T08:59:59.950Z", closed("2027-04-22T09:00:00Z"))
      element.remove()
      setSystemTime(new Date("2027-04-22T09:00:00.100Z"))
      await new Promise((resolve) => setTimeout(resolve, 250))
      expect(asked).toBe(1)
    })
  })

  describe("confirmation held back", () => {
    test("says the confirmation was not sent, makes no saved claim, and sends again on request", async () => {
      const typed = { ...session.contact, typed_email: "ada@example.com" }
      let setEmails = 0
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
        const reply = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
        switch (route) {
          case "GET /client/v1/channels/pk_test":
            return reply(200, { ...inbox, chat: { ...inbox.chat, ask_email_offline: true }, mode: "async" })
          case "POST /client/v1/session":
            return reply(201, { ...session, inbox })
          case "GET /client/v1/conversations":
            return reply(200, { items: [] })
          case "POST /client/v1/conversations": {
            const { client_id } = JSON.parse(String(init?.body)) as { client_id: string }
            return reply(201, {
              conversation: {
                id: "c1",
                kind: "conversation",
                subject: "Hello",
                status: "open",
                unread: false,
                can_rate: false,
                created_at: at,
              },
              message: message("m1", "Hello", "contact", client_id),
            })
          }
          case "PUT /client/v1/contact/email":
            setEmails++
            return reply(200, {
              ...typed,
              email_confirmation: { email: "ada@example.com", state: setEmails > 1 ? "sent" : "limited" },
            })
          default:
            return reply(204, {})
        }
      }) as typeof fetch
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket

      const element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale: "en" })
      await compose(element)
      const textarea = panel(element).querySelector<HTMLTextAreaElement>("textarea")!
      textarea.value = "Hello"
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
      await until(() => panel(element).querySelector(".card input") !== null)
      const input = panel(element).querySelector<HTMLInputElement>(".card input")!
      input.value = "ada@example.com"
      panel(element).querySelector<HTMLFormElement>(".card form")!.requestSubmit()
      await until(() => setEmails === 1 && panel(element).textContent?.includes("couldn't send") === true)

      const text = panel(element).textContent ?? ""
      expect(text).toContain("We couldn't send the confirmation now. Try again later.")
      expect(text).not.toContain("Thanks!")
      expect(text).not.toContain("We sent")

      const again = [...panel(element).querySelectorAll<HTMLButtonElement>(".mail button")].find(
        (button) => button.textContent === "Send again"
      )!
      again.click()
      await until(() => panel(element).textContent?.includes("Check your inbox") === true)
      expect(panel(element).textContent).toContain("Check your inbox")
    })
  })

  describe("comment after No", () => {
    const article: ClientHelpArticle = {
      id: "a1",
      number: 1,
      locale: "tr",
      fallback: true,
      title: "Refunds",
      body_html: "<p>Within 14 days.</p>",
      updated_at: at,
      url: "https://help.example.com/refunds",
      related: [],
    }
    const conversation = {
      id: "f1",
      kind: "feedback",
      subject: "Refunds",
      status: "open",
      unread: false,
      created_at: at,
    }

    async function rated({
      comments = true,
      anonymous = true,
      contact = session.contact,
      stored = false,
      answer = () => [201, { conversation, message: message("m1", "No dates", "contact") }],
    }: {
      comments?: boolean
      anonymous?: boolean
      contact?: ClientSession["contact"]
      stored?: boolean
      answer?: () => [number, unknown]
    } = {}) {
      const sent: Record<string, unknown>[] = []
      const first: ClientInbox = {
        ...inbox,
        chat: { ...inbox.chat, allow_anonymous: anonymous },
        help: { url: "https://help.example.com", locales: ["en", "tr"], default_locale: "en" },
      }
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
        const reply = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
        const help = "GET /client/v1/channels/pk_test/help"
        if (route === "GET /client/v1/channels/pk_test") return reply(200, first)
        if (route === help) return reply(200, { center: { comments }, collections: [], suggested: [], popular: [] })
        if (route === `${help}/articles/a1`) return reply(200, article)
        if (route.endsWith("/client/v1/session")) return reply(200, { ...session, contact, inbox: first })
        if (route === "GET /client/v1/conversations") return reply(200, { items: [] })
        if (route === "POST /client/v1/feedback") {
          sent.push(JSON.parse(String(init?.body)))
          return reply(...answer())
        }
        return new Response(null, { status: 204 })
      }) as typeof fetch
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
      if (stored)
        localStorage.setItem(
          "yuva:pk_test",
          JSON.stringify({ visitor_id: "v1", session: { token: "t1", expires_at: session.expires_at, sub: null } })
        )
      const element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale: "en" })
      await until(() => panel(element).querySelector(".home") !== null && (!stored || sockets.length > 0))
      await element.openApp("help", { article: "a1" })
      await until(() => button(element, "No") !== undefined)
      return { element, sent }
    }
    const button = (element: YuvaChatElement, label: string) =>
      [...panel(element).querySelectorAll("button")].find((node) => node.textContent === label)
    const area = (element: YuvaChatElement) => panel(element).querySelector<HTMLTextAreaElement>(".app textarea")
    const email = (element: YuvaChatElement) =>
      panel(element).querySelector<HTMLInputElement>('.app input[type="email"]')
    const type = (field: HTMLInputElement | HTMLTextAreaElement, value: string) => {
      field.value = value
      field.dispatchEvent(new Event("input", { bubbles: true }))
    }
    const error = (element: YuvaChatElement) => panel(element).querySelector('.app [role="alert"]')?.textContent
    const status = (element: YuvaChatElement) => panel(element).querySelector('.app [role="status"]')?.textContent
    const settled = () => new Promise((resolve) => setTimeout(resolve, 20))

    test("asks what was missing and sends it with the article", async () => {
      const { element, sent } = await rated()
      expect(area(element)).toBeNull()
      button(element, "No")!.click()
      await until(() => area(element) !== null)
      expect(area(element)!.closest("label")!.textContent).toBe("What was missing?")
      expect(area(element)!.maxLength).toBe(2000)
      expect(button(element, "Send")!.disabled).toBe(true)

      type(area(element)!, " No dates ")
      type(email(element)!, "ada")
      button(element, "Send")!.click()
      expect(error(element)).toBe("Enter a valid e-mail address.")
      expect(shadow(element).activeElement).toBe(email(element))
      expect(sent).toEqual([])

      let blurs = 0
      email(element)!.addEventListener("blur", () => blurs++)
      type(email(element)!, "ada@example.com")
      expect(error(element)).toBeUndefined()
      expect(shadow(element).activeElement).toBe(email(element))
      expect(blurs).toBe(0)
      button(element, "Send")!.click()
      expect(button(element, "Sending…")!.disabled).toBe(true)
      await until(() => status(element) === "Thank you. The team will read it.")
      expect(status(element)).toBe("Thank you. The team will read it.")
      expect(area(element)).toBeNull()
      expect(sent).toHaveLength(1)
      expect(sent[0]).toMatchObject({
        body: "No dates",
        help_article_id: "a1",
        locale: "tr",
        email: "ada@example.com",
        allow_email: true,
      })
    })

    test("a failure keeps the text, and the retry is the same request", async () => {
      let answer: [number, unknown] = [500, { code: "internal" }]
      const { element, sent } = await rated({ answer: () => answer })
      button(element, "No")!.click()
      await until(() => area(element) !== null)
      type(area(element)!, "No dates")
      button(element, "Send")!.click()
      await until(() => error(element) !== undefined)
      expect(error(element)).toBe("Could not send. Try again.")
      expect(area(element)!.value).toBe("No dates")

      button(element, "Yes")!.click()
      expect(area(element)).toBeNull()
      button(element, "No")!.click()
      expect(area(element)!.value).toBe("No dates")

      answer = [201, { conversation, message: message("m1", "No dates", "contact") }]
      button(element, "Try again")!.click()
      await until(() => status(element) === "Thank you. The team will read it.")
      expect(sent).toHaveLength(2)
      expect(sent[1]).toEqual(sent[0]!)
      expect(sent[1]).toMatchObject({ allow_email: false })
    })

    test("names a failure thrown by another bundle's ApiError", async () => {
      const { element } = await rated()
      const foreign = Object.assign(new Error("429 rate_limited"), { status: 429, code: "rate_limited" })
      const send = spyOn(YuvaClient.prototype, "sendFeedback").mockRejectedValue(foreign)
      try {
        button(element, "No")!.click()
        await until(() => area(element) !== null)
        type(area(element)!, "No dates")
        button(element, "Send")!.click()
        await until(() => error(element) !== undefined)
        expect(error(element)).toBe("Too many attempts. Wait a moment and try again.")

        await element.openApp("feedback")
        await until(() => button(element, "Send feedback") !== undefined)
        type(area(element)!, "No dates")
        button(element, "Send feedback")!.click()
        await until(() => panel(element).textContent!.includes("Too many attempts"))
        expect(panel(element).textContent).toContain("Too many attempts. Wait a moment and try again.")
      } finally {
        send.mockRestore()
      }
    })

    test("the roadmap and subscribe apps name another bundle's failure too", async () => {
      const { element } = await rated()
      const foreign = Object.assign(new Error("429 rate_limited"), { status: 429, code: "rate_limited" })
      const idea = {
        id: "i1",
        title: "Dark mode",
        body_html: "",
        opening_post_id: "p1",
        stage: "ideas",
        state: "published",
        votes: 1,
        reply_count: 0,
      } as unknown as Discussion
      const client = YuvaClient.prototype
      const spies = [
        spyOn(client, "listIdeas").mockResolvedValue({ items: [idea] }),
        spyOn(client, "readerSignIn").mockRejectedValue(foreign),
        spyOn(client, "lists").mockResolvedValue({
          lists: [{ id: "l1", name: "News" }],
          form_token: "f1",
        } as unknown as ClientMailingLists),
        spyOn(client, "subscribe").mockRejectedValue(foreign),
      ]
      const limited = () => panel(element).textContent!.includes("Too many attempts. Wait a moment and try again.")
      try {
        await element.openApp("roadmap")
        await until(() => panel(element).querySelector(".vote") !== null)
        panel(element).querySelector<HTMLButtonElement>(".vote")!.click()
        await until(limited)
        expect(limited()).toBe(true)

        await element.openApp("subscribe")
        await until(() => button(element, "Subscribe") !== undefined)
        expect(limited()).toBe(false)
        email(element)!.value = "ada@example.com"
        panel(element).querySelector<HTMLInputElement>("#yuva-consent")!.checked = true
        button(element, "Subscribe")!.click()
        await new Promise((resolve) => setTimeout(resolve, 2200))
        expect(limited()).toBe(true)
      } finally {
        for (const spy of spies) spy.mockRestore()
      }
    })

    test("does not ask a visitor whose address is known for it", async () => {
      const { element, sent } = await rated({
        stored: true,
        contact: { ...session.contact, typed_email: "ada@example.com" },
      })
      button(element, "No")!.click()
      await until(() => area(element) !== null)
      expect(email(element)).toBeNull()
      type(area(element)!, "No dates")
      button(element, "Send")!.click()
      await until(() => sent.length > 0)
      expect(sent[0]).toMatchObject({ allow_email: true })
      expect(sent[0]).not.toHaveProperty("email")
    })

    test("is hidden when the center takes no comments, and shown to a signed-in visitor of a channel without anonymous ones", async () => {
      const off = await rated({ comments: false })
      button(off.element, "No")!.click()
      await settled()
      expect(status(off.element)).toBe("Thanks for your feedback")
      expect(area(off.element)).toBeNull()
      off.element.remove()

      const signedIn = await rated({
        anonymous: false,
        stored: true,
        contact: { ...session.contact, identified: true, email: "ada@example.com" },
      })
      button(signedIn.element, "No")!.click()
      await until(() => area(signedIn.element) !== null)
      expect(area(signedIn.element)).not.toBeNull()
    })
  })

  describe("transcript and split", () => {
    const conversation: ClientConversation = {
      id: "c1",
      kind: "conversation",
      subject: "Billing",
      status: "open",
      unread: false,
      can_rate: false,
      created_at: at,
    }
    const visitor = session.contact
    const known = { ...visitor, email: "ada@example.com" }

    function serve({
      contact = visitor,
      transcript = true,
      answer = () => [202, { state: "sent" }],
    }: {
      contact?: ClientSession["contact"]
      transcript?: boolean
      answer?: (body: { email?: string }) => [number, unknown]
    } = {}) {
      const served = {
        contact,
        conversation,
        messages: [message("m1", "Hello", "contact"), message("m2", "Another question", "contact")],
        sent: [] as { email?: string }[],
        loads: 0,
      }
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
        const reply = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
        const current = { ...inbox, chat: { ...inbox.chat, transcript } }
        if (route === "GET /client/v1/channels/pk_test") return reply(200, current)
        if (route.endsWith("/client/v1/session"))
          return reply(200, { ...session, contact: served.contact, inbox: current })
        if (route === "GET /client/v1/conversations") return reply(200, { items: [served.conversation] })
        if (route === "GET /client/v1/conversations/c1") return reply(200, served.conversation)
        if (route === "GET /client/v1/conversations/c1/messages") {
          served.loads++
          return reply(200, { items: served.messages })
        }
        if (route === "POST /client/v1/conversations/c1/transcript") {
          const body = JSON.parse(String(init?.body)) as { email?: string }
          served.sent.push(body)
          return reply(...answer(body))
        }
        return reply(204, {})
      }) as typeof fetch
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
      localStorage.setItem(
        "yuva:pk_test",
        JSON.stringify({ visitor_id: "v1", session: { token: "t1", expires_at: session.expires_at, sub: null } })
      )
      return served
    }

    async function thread(): Promise<YuvaChatElement> {
      const element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale: "en" })
      await until(() => panel(element).querySelector(".home .item") !== null)
      panel(element).querySelector<HTMLButtonElement>(".home .item")!.click()
      await until(() => panel(element).querySelector(".bubble:not(.greeting)") !== null && sockets.length > 0)
      return element
    }
    const more = (element: YuvaChatElement) =>
      panel(element).querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')
    const item = (element: YuvaChatElement) => panel(element).querySelector<HTMLButtonElement>('[role="menuitem"]')
    const card = (element: YuvaChatElement) =>
      panel(element).querySelector<HTMLFormElement>('form[aria-label="E-mail me this conversation"]:not([hidden])')
    const note = (element: YuvaChatElement) => card(element)?.querySelector('[role="status"]')?.textContent
    const ask = (element: YuvaChatElement) => {
      more(element)!.click()
      item(element)!.click()
    }
    const submit = (element: YuvaChatElement, email: string) => {
      card(element)!.querySelector("input")!.value = email
      card(element)!.requestSubmit()
    }

    test("the menu offers it only while the channel allows transcripts, and Escape closes the menu alone", async () => {
      serve({ transcript: false })
      const off = await thread()
      expect(more(off)).toBeNull()
      off.remove()
      sessionStorage.clear()
      sockets.length = 0

      serve()
      const element = await thread()
      expect(more(element)!.getAttribute("aria-expanded")).toBe("false")
      more(element)!.click()
      expect(more(element)!.getAttribute("aria-expanded")).toBe("true")
      expect(item(element)!.textContent).toBe("E-mail me this conversation")
      expect(shadow(element).activeElement).toBe(item(element))
      item(element)!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))
      expect(item(element)).toBeNull()
      expect(shadow(element).activeElement).toBe(more(element))
      expect(panel(element).hidden).toBe(false)

      more(element)!.click()
      panel(element).querySelector<HTMLElement>(".scroll")!.click()
      expect(item(element)).toBeNull()
    })

    test("a verified address gets it at once", async () => {
      const served = serve({ contact: known })
      const element = await thread()
      ask(element)
      await until(() => note(element) === "Sent to ada@example.com")
      expect(note(element)).toBe("Sent to ada@example.com")
      expect(served.sent).toEqual([{ email: "ada@example.com" }])
      expect(card(element)!.querySelector("label")!.hidden).toBe(true)
    })

    test("without one it asks, says to confirm, and follows the confirmation", async () => {
      const served = serve({
        contact: { ...visitor, typed_email: "ada@example" },
        answer: ({ email }) => {
          served.contact = {
            ...visitor,
            typed_email: email,
            email_confirmation: { email: email!, state: "sent", expires_at: "2099-01-01T00:00:00Z" },
          }
          return [202, { state: "confirm_email" }]
        },
      })
      const element = await thread()
      ask(element)
      const input = card(element)!.querySelector("input")!
      expect(input.value).toBe("ada@example")
      expect(shadow(element).activeElement).toBe(input)
      submit(element, "ada")
      expect(card(element)!.querySelector("label .error")!.textContent).toBe("Enter a valid e-mail address.")
      expect(served.sent).toEqual([])

      submit(element, "ada@example.com")
      await until(() => note(element) === "Check your e-mail to confirm")
      expect(note(element)).toBe("Check your e-mail to confirm")
      expect(served.sent).toEqual([{ email: "ada@example.com" }])

      sockets[0]!.receive({
        id: 6,
        type: "contact.updated",
        created_at: at,
        data: { ...known, email_confirmation: { email: "ada@example.com", state: "confirmed" } },
      } as ClientRealtimeMessage)
      expect(note(element)).toBe("Sent to ada@example.com")
    })

    test("a confirmation that was held back is not called sent", async () => {
      const served = serve({
        answer: ({ email }) => {
          served.contact = {
            ...visitor,
            typed_email: email,
            email_confirmation: { email: email!, state: "limited" },
          }
          return [202, { state: "confirm_email" }]
        },
      })
      const element = await thread()
      ask(element)
      submit(element, "ada@example.com")
      await until(() => note(element) === "Try again later")
      expect(note(element)).toBe("Try again later")
    })

    test("the confirmation of another address says nothing about the one asked for", async () => {
      const served = serve({
        answer: ({ email }) => {
          served.contact = {
            ...visitor,
            typed_email: email,
            email_confirmation: { email: "Ada@Example.com", state: "sent", expires_at: "2099-01-01T00:00:00Z" },
          }
          return [202, { state: "confirm_email" }]
        },
      })
      const element = await thread()
      ask(element)
      submit(element, "ada@example.com")
      await until(() => note(element) === "Check your e-mail to confirm")
      sockets[0]!.receive({
        id: 6,
        type: "contact.updated",
        created_at: at,
        data: {
          ...visitor,
          email: "b@example.com",
          email_confirmation: { email: "b@example.com", state: "confirmed" },
        },
      } as ClientRealtimeMessage)
      expect(note(element)).toBe("Check your e-mail to confirm")
    })

    test("choosing it again while it is being sent does not send twice", async () => {
      const served = serve({ contact: known })
      const element = await thread()
      ask(element)
      ask(element)
      expect(card(element)!.getAttribute("aria-busy")).toBe("true")
      ;[...card(element)!.querySelectorAll("button")].find((node) => node.textContent === "Cancel")!.click()
      expect(card(element)).toBeNull()
      ask(element)
      await until(() => note(element) === "Sent to ada@example.com")
      expect(note(element)).toBe("Sent to ada@example.com")
      expect(served.sent).toHaveLength(1)
    })

    test("names a limit, an address that bounces and a failure", async () => {
      let answer: [number, unknown] = [429, { code: "rate_limited" }]
      const served = serve({ contact: known, answer: () => answer })
      const element = await thread()
      ask(element)
      await until(() => note(element) === "Try again later")
      expect(note(element)).toBe("Try again later")
      expect(card(element)!.querySelector<HTMLButtonElement>("[type=submit]")!.hidden).toBe(true)

      answer = [500, { code: "internal" }]
      ask(element)
      await until(() => note(element) === "Could not send. Try again.")
      expect(card(element)!.querySelector("[type=submit]")!.textContent).toBe("Try again")

      answer = [409, { code: "suppressed" }]
      card(element)!.requestSubmit()
      await until(() => note(element) === "This address cannot receive mail")
      expect(card(element)!.querySelector("input")!.value).toBe("ada@example.com")

      answer = [202, { state: "sent" }]
      submit(element, "ada@work.example")
      await until(() => note(element) === "Sent to ada@work.example")
      expect(note(element)).toBe("Sent to ada@work.example")
      expect(served.sent.at(-1)).toEqual({ email: "ada@work.example" })
    })

    test("a changed split_at loads the messages again, once", async () => {
      const served = serve()
      const element = await thread()
      const bubbles = () =>
        [...panel(element).querySelectorAll(".bubble:not(.greeting)")].map((bubble) => bubble.textContent)
      expect(bubbles()).toEqual(["Hello", "Another question"])
      const update = (id: number, split_at?: string) =>
        sockets[0]!.receive({
          id,
          type: "conversation.updated",
          conversation_id: "c1",
          created_at: at,
          data: { id: "c1", status: "open", can_rate: false, updated_at: at, split_at },
        })
      update(5)
      expect(served.loads).toBe(1)

      served.messages = served.messages.slice(0, 1)
      served.conversation = { ...conversation, split_at: "2026-10-13T11:00:00Z" }
      const textarea = panel(element).querySelector<HTMLTextAreaElement>("textarea")!
      textarea.value = "Half a sentence"
      update(6, "2026-10-13T11:00:00Z")
      sockets[0]!.receive({ type: "resync_required" } as ClientRealtimeMessage)
      await until(() => bubbles().length === 1)
      await new Promise((resolve) => setTimeout(resolve, 80))
      expect(served.loads).toBe(2)
      expect(textarea.isConnected && textarea.value).toBe("Half a sentence")
      expect(bubbles()).toEqual(["Hello"])
      update(7, "2026-10-13T11:00:00Z")
      await new Promise((resolve) => setTimeout(resolve, 80))
      expect(served.loads).toBe(2)
    })
  })

  describe("removed conversation", () => {
    const conversation = {
      id: "c1",
      kind: "conversation" as const,
      subject: "Billing",
      status: "open" as const,
      unread: false,
      can_rate: false,
      created_at: at,
    }

    test("leaves the list, closes the open thread with a line, and the next message starts a new conversation", async () => {
      const started: Record<string, unknown>[] = []
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
        const reply = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
        if (route === "GET /client/v1/channels/pk_test") return reply(200, inbox)
        if (route === "POST /client/v1/session") return reply(201, session)
        if (route === "GET /client/v1/session") return reply(200, { ...session, token: undefined })
        if (route === "GET /client/v1/conversations") return reply(200, { items: [conversation] })
        if (route === "GET /client/v1/conversations/c1/messages") return reply(200, { items: [] })
        if (route === "POST /client/v1/conversations") {
          const body = JSON.parse(String(init?.body)) as Record<string, unknown>
          started.push(body)
          const created: ClientConversationCreated = {
            conversation: { ...conversation, id: "c2", subject: "Again" },
            message: { ...message("m9", "Again", "contact", String(body.client_id)), conversation_id: "c2" },
          }
          return reply(201, created)
        }
        return reply(204, {})
      }) as typeof fetch
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
      localStorage.setItem(
        "yuva:pk_test",
        JSON.stringify({ visitor_id: "v1", session: { token: "t1", expires_at: session.expires_at, sub: null } })
      )

      const element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale: "en" })
      await until(() => panel(element).querySelector(".home .item") !== null)
      panel(element).querySelector<HTMLButtonElement>(".home .item")!.click()
      await until(() => panel(element).querySelector("textarea") !== null)
      await until(() => sockets.length > 0)

      sockets[0]!.receive({
        id: 5,
        type: "conversation.removed",
        conversation_id: "c1",
        created_at: at,
        data: { id: "c1" },
      })
      await until(() => panel(element).querySelector("textarea") === null)
      expect(panel(element).querySelector(".home")).not.toBeNull()
      expect(panel(element).querySelector(".home .item")).toBeNull()
      const banner = panel(element).querySelector<HTMLElement>(".banner")!
      expect(banner.hidden).toBe(false)
      expect(banner.textContent).toBe("This conversation is no longer available.")

      await compose(element)
      expect(banner.hidden).toBe(true)
      const textarea = panel(element).querySelector<HTMLTextAreaElement>("textarea")!
      textarea.value = "Again"
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
      await until(() => started.length > 0)
      expect(started).toHaveLength(1)
      expect(started[0]?.body).toBe("Again")
    })

    test("a list that is not open drops it without a line", async () => {
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
        const reply = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
        if (route === "GET /client/v1/channels/pk_test") return reply(200, inbox)
        if (route === "POST /client/v1/session") return reply(201, session)
        if (route === "GET /client/v1/session") return reply(200, { ...session, token: undefined })
        if (route === "GET /client/v1/conversations") return reply(200, { items: [conversation] })
        return reply(204, {})
      }) as typeof fetch
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
      localStorage.setItem(
        "yuva:pk_test",
        JSON.stringify({ visitor_id: "v1", session: { token: "t1", expires_at: session.expires_at, sub: null } })
      )
      const element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale: "en" })
      await until(() => panel(element).querySelector(".home .item") !== null)
      await until(() => sockets.length > 0)
      sockets[0]!.receive({
        id: 5,
        type: "conversation.removed",
        conversation_id: "c1",
        created_at: at,
        data: { id: "c1" },
      })
      await until(() => panel(element).querySelector(".home .item") === null)
      expect(panel(element).querySelector(".home .item")).toBeNull()
      expect(panel(element).querySelector<HTMLElement>(".banner")!.hidden).toBe(true)
    })
  })
  describe("focus and keyboard", () => {
    const browser = globalThis as unknown as { happyDOM: { setViewport(size: { width: number }): void } }
    const conversation = (id: string, subject: string): ClientConversation => ({
      id,
      kind: "conversation",
      subject,
      status: "open",
      unread: false,
      can_rate: false,
      created_at: at,
    })
    const article: ClientHelpArticle = {
      id: "a1",
      number: 1,
      locale: "en",
      fallback: false,
      title: "Refunds",
      body_html: "<p>Within 14 days.</p>",
      updated_at: at,
      url: "https://help.example.com/refunds",
      related: [],
    }
    const summary = { id: "a1", number: 1, locale: "en", title: "Refunds", excerpt: "", url: article.url }
    const withHelp: ClientInbox = {
      ...inbox,
      help: { url: "https://help.example.com", locales: ["en"], default_locale: "en" },
    }

    function serve(conversations: ClientConversation[] = [], first: ClientInbox = withHelp): void {
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
        const reply = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
        const help = "GET /client/v1/channels/pk_test/help"
        if (route === "GET /client/v1/channels/pk_test") return reply(200, first)
        if (route === help) return reply(200, { center: {}, collections: [], suggested: [], popular: [summary] })
        if (route === `${help}/articles/a1`) return reply(200, article)
        if (route === "GET /client/v1/session") return reply(200, { ...session, token: undefined, inbox: first })
        if (route === "GET /client/v1/conversations") return reply(200, { items: conversations })
        if (route.endsWith("/messages"))
          return reply(200, {
            items: [
              {
                ...message("m1", "See the file", "member"),
                attachments: [{ id: "f1", filename: "invoice.pdf", content_type: "application/pdf", size: 1000 }],
              },
            ],
          })
        return reply(204, {})
      }) as typeof fetch
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
      if (conversations.length > 0)
        localStorage.setItem(
          "yuva:pk_test",
          JSON.stringify({ visitor_id: "v1", session: { token: "t1", expires_at: session.expires_at, sub: null } })
        )
    }

    const chat = (attributes: Record<string, string> = {}) =>
      mount({ channel: "pk_test", server: "http://yuva.test", locale: "en", ...attributes })
    const focused = (element: YuvaChatElement) => shadow(element).activeElement as HTMLElement | null
    const find = (element: YuvaChatElement, selector: string) => panel(element).querySelector<HTMLElement>(selector)
    const button = (element: YuvaChatElement, label: string) =>
      [...panel(element).querySelectorAll<HTMLElement>("button")].find(
        (node) => (node.getAttribute("aria-label") ?? node.textContent) === label
      )!
    const press = (node: Element, key: string, shiftKey = false) => {
      const event = new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, composed: true, cancelable: true })
      node.dispatchEvent(event)
      return event
    }
    async function opened(conversations?: ClientConversation[]): Promise<YuvaChatElement> {
      serve(conversations)
      const element = chat()
      launcher(element)!.click()
      await until(() => find(element, ".home") !== null)
      return element
    }
    async function live(element: YuvaChatElement): Promise<FakeSocket> {
      await until(() => sockets.length > 0)
      expect(element.isOpen).toBe(true)
      return sockets.at(-1)!
    }

    test("the launcher comes before the panel", () => {
      const element = chat()
      const order = [...shadow(element).children].filter((node) => node.matches(".launcher, .panel"))
      expect(order).toEqual([launcher(element)!, panel(element)])
    })

    test("opening by the launcher or a method moves focus to the heading, or to the composer on a thread", async () => {
      const element = await opened()
      expect(focused(element)).toBe(find(element, ".title"))
      expect(focused(element)?.getAttribute("tabindex")).toBe("-1")

      await compose(element)
      expect(focused(element)).toBe(find(element, "textarea"))
      element.close()
      expect(focused(element)).toBe(launcher(element))
      await element.open()
      expect(focused(element)).toBe(find(element, "textarea"))
    })

    test("every new screen takes focus", async () => {
      const element = await opened([conversation("c1", "Billing"), conversation("c2", "Delivery")])
      button(element, "All conversations").click()
      expect(find(element, ".title")?.textContent).toBe("All conversations")
      expect(focused(element)).toBe(find(element, ".title"))

      find(element, ".list .item")!.click()
      expect(focused(element)).toBe(find(element, "textarea"))

      button(element, "Back").click()
      expect(find(element, ".home")).not.toBeNull()
      expect(focused(element)).toBe(find(element, ".title"))
    })

    test("an app and its own screens take focus", async () => {
      const element = await opened()
      await element.openApp("help")
      expect(find(element, ".title")?.textContent).toBe("Help center")
      expect(focused(element)).toBe(find(element, ".title"))

      await until(() => find(element, ".hrow") !== null)
      find(element, ".hrow")!.focus()
      find(element, ".hrow")!.click()
      expect(focused(element)).toBe(find(element, ".hback button"))
      await until(() => find(element, ".article-title") !== null)
      expect(focused(element)).toBe(find(element, ".article-title"))

      find(element, ".hback button")!.click()
      expect(focused(element)).toBe(find(element, ".app h2"))
    })

    test("a realtime frame keeps focus and typed text on Home", async () => {
      const element = await opened([conversation("c1", "Billing")])
      const socket = await live(element)
      const search = find(element, ".search input") as HTMLInputElement
      search.focus()
      search.value = "refu"
      socket.receive({ type: "inbox.updated", created_at: at, data: { ...withHelp, name: "Shop" } })
      const next = find(element, ".search input") as HTMLInputElement
      expect(next).not.toBe(search)
      expect(next.value).toBe("refu")
      expect(focused(element)).toBe(next)

      find(element, ".item")!.focus()
      socket.receive({
        id: 1,
        type: "message.created",
        conversation_id: "c1",
        created_at: at,
        data: message("m2", "Hello", "member"),
      })
      expect(find(element, ".item")?.className).toBe("item unread")
      expect(focused(element)).toBe(find(element, ".item"))
    })

    test("a realtime frame keeps focus on the same conversation in the list", async () => {
      const element = await opened([conversation("c1", "Billing"), conversation("c2", "Delivery")])
      const socket = await live(element)
      button(element, "All conversations").click()
      const items = () => [...panel(element).querySelectorAll<HTMLElement>(".list .item")]
      const last = items()[1]!
      const id = last.dataset.key!
      last.focus()
      socket.receive({
        id: 1,
        type: "message.created",
        conversation_id: id,
        created_at: "2026-10-14T10:00:00Z",
        data: { ...message("m2", "Hello", "member"), conversation_id: id, created_at: "2026-10-14T10:00:00Z" },
      })
      expect(items()[0]?.dataset.key).toBe(id)
      expect(focused(element)).toBe(items()[0]!)
    })

    test("a realtime frame keeps focus on the same control of a thread", async () => {
      const element = await opened([conversation("c1", "Billing")])
      const socket = await live(element)
      find(element, ".item")!.click()
      await until(() => find(element, ".att") !== null)
      const file = find(element, ".att")!
      file.focus()
      const frame = (id: number) =>
        socket.receive({
          id,
          type: "message.created",
          conversation_id: "c1",
          created_at: at,
          data: message(`n${id}`, "Hello", "member"),
        })
      frame(1)
      expect(find(element, ".att")).not.toBe(file)
      expect(focused(element)).toBe(find(element, ".att"))

      button(element, "Back").focus()
      frame(2)
      expect(focused(element)).toBe(button(element, "Back"))
    })

    test("a frame never takes focus from the page, and a screen that goes away hands it on", async () => {
      const element = await opened([conversation("c1", "Billing")])
      const socket = await live(element)
      find(element, ".item")!.click()
      const field = document.createElement("input")
      document.body.append(field)
      field.focus()
      socket.receive({ type: "inbox.updated", created_at: at, data: withHelp })
      expect(document.activeElement).toBe(field)

      find(element, "textarea")!.focus()
      socket.receive({
        id: 5,
        type: "conversation.removed",
        conversation_id: "c1",
        created_at: at,
        data: { id: "c1" },
      })
      expect(find(element, ".home")).not.toBeNull()
      expect(focused(element)).toBe(find(element, ".title"))
    })

    test("Escape closes from the panel and the launcher and returns focus there", async () => {
      const element = await opened()
      press(focused(element)!, "Escape")
      expect(element.isOpen).toBe(false)
      expect(focused(element)).toBe(launcher(element))

      await element.open()
      launcher(element)!.focus()
      press(launcher(element)!, "Escape")
      expect(element.isOpen).toBe(false)
      expect(focused(element)).toBe(launcher(element))
    })

    test("Escape in a filled search field clears it first", async () => {
      const element = await opened()
      const search = find(element, ".search input") as HTMLInputElement
      search.focus()
      search.value = "refund"
      press(search, "Escape")
      expect(search.value).toBe("")
      expect(element.isOpen).toBe(true)
      press(search, "Escape")
      expect(element.isOpen).toBe(false)
    })

    test("at phone width the open panel is modal and Tab stays inside", async () => {
      const wide = window.innerWidth
      try {
        const element = await opened()
        expect(panel(element).getAttribute("aria-modal")).toBe("false")
        const close = button(element, "Close")
        const last = [...panel(element).querySelectorAll<HTMLElement>("button")].at(-1)!
        last.focus()
        expect(press(last, "Tab").defaultPrevented).toBe(false)

        browser.happyDOM.setViewport({ width: 400 })
        await until(() => panel(element).getAttribute("aria-modal") === "true")
        expect(panel(element).getAttribute("aria-modal")).toBe("true")
        press(last, "Tab")
        expect(focused(element)).toBe(close)
        press(close, "Tab", true)
        expect(focused(element)).toBe(last)
        find(element, ".title")!.focus()
        expect(press(find(element, ".title")!, "Tab").defaultPrevented).toBe(false)
        press(find(element, ".title")!, "Tab", true)
        expect(focused(element)).toBe(last)

        element.close()
        expect(panel(element).getAttribute("aria-modal")).toBe("false")
        expect(press(launcher(element)!, "Tab").defaultPrevented).toBe(false)
      } finally {
        browser.happyDOM.setViewport({ width: wide })
      }
    })

    describe("theme and place", () => {
      const device = (
        globalThis as unknown as { happyDOM: { settings: { device: { prefersColorScheme: "light" | "dark" } } } }
      ).happyDOM.settings.device

      const insets = { top: 47, right: 10, bottom: 34, left: 8 }
      const screen = { width: 1000, height: 700 }
      const pixels = (node: Element, property: string): number =>
        new Function(
          `return ${getComputedStyle(node)
            .getPropertyValue(property)
            .replace(/env\(safe-area-inset-(\w+), 0px\)/g, (_, side: keyof typeof insets) => `${insets[side]}px`)
            .replaceAll("100dvh", `${screen.height}px`)
            .replaceAll("100vw", `${screen.width}px`)
            .replaceAll("min(", "Math.min(")
            .replaceAll("calc(", "(")
            .replaceAll("px", "")}`
        )() as number
      const top = (element: YuvaChatElement) =>
        screen.height -
        pixels(element, "bottom") -
        pixels(panel(element), "bottom") -
        pixels(panel(element), "block-size")

      afterEach(() => {
        device.prefersColorScheme = "light"
      })

      test("theme forces light or dark on the launcher, the panel and its apps, and changes live", async () => {
        const element = await opened()
        await element.openApp("help")
        await until(() => find(element, ".hrow") !== null)
        const row = find(element, ".hrow")!
        const style = (node: Element, property: string) => getComputedStyle(node).getPropertyValue(property)
        const shown = () => [
          style(launcher(element)!, "box-shadow"),
          style(panel(element), "background-color"),
          style(row, "color"),
        ]
        const light = ["0 12px 40px rgb(15 23 42 / 0.18)", "#ffffff", "#0b0b0f"]
        const dark = ["0 12px 40px rgb(0 0 0 / 0.5)", "#09090b", "#fafafa"]
        const scheme = () => getComputedStyle(element).getPropertyValue("color-scheme")

        expect(shown()).toEqual(light)
        element.setAttribute("theme", "dark")
        expect(shown()).toEqual(dark)
        expect(scheme()).toBe("dark")

        device.prefersColorScheme = "dark"
        element.setAttribute("theme", "light")
        expect(shown()).toEqual(light)
        expect(scheme()).toBe("light")
        element.setAttribute("theme", "auto")
        expect(shown()).toEqual(dark)
        element.removeAttribute("theme")
        expect(shown()).toEqual(dark)
        expect(find(element, ".hrow")).toBe(row)
      })

      test("offsets move the launcher from its side and keep the panel in the viewport", async () => {
        const element = await opened()
        expect(pixels(element, "bottom")).toBe(20 + insets.bottom)
        expect(pixels(element, "right")).toBe(20 + insets.right)
        expect(top(element)).toBe(20 + insets.top)

        element.style.setProperty("--yuva-offset-x", "32px")
        element.style.setProperty("--yuva-offset-y", "96px")
        expect(pixels(element, "bottom")).toBe(96 + insets.bottom)
        expect(pixels(element, "right")).toBe(32 + insets.right)
        expect(top(element)).toBe(20 + insets.top)
        element.setAttribute("launcher", "hidden")
        expect(top(element)).toBe(20 + insets.top)

        element.setAttribute("position", "left")
        expect(getComputedStyle(element).getPropertyValue("right")).toBe("auto")
        expect(pixels(element, "left")).toBe(32 + insets.left)

        expect(pixels(panel(element), "inline-size")).toBe(400)
        element.style.setProperty("--yuva-offset-x", "700px")
        expect(pixels(panel(element), "inline-size")).toBe(1000 - 700 - 20 - insets.left - insets.right)
      })

      test("offsets leave the embedded layout in place", async () => {
        serve()
        const element = chat({ layout: "embedded" })
        await until(() => find(element, ".home") !== null)
        element.style.setProperty("--yuva-offset-y", "96px")
        expect(getComputedStyle(element).getPropertyValue("position")).toBe("relative")
        expect(getComputedStyle(element).getPropertyValue("inset")).toBe("auto")
      })

      test("offsets leave the full-screen phone panel in place", async () => {
        const wide = window.innerWidth
        try {
          const element = await opened()
          element.style.setProperty("--yuva-offset-y", "96px")
          browser.happyDOM.setViewport({ width: 400 })
          const phone = getComputedStyle(panel(element))
          expect(phone.getPropertyValue("position")).toBe("fixed")
          expect(phone.getPropertyValue("inset")).toMatch(/^0(px)?$/)
          expect(phone.getPropertyValue("padding-block")).toContain("env(safe-area-inset-bottom, 0px)")
        } finally {
          browser.happyDOM.setViewport({ width: wide })
        }
      })
    })

    test("nothing takes focus on page load", async () => {
      serve()
      const field = document.createElement("input")
      document.body.append(field)
      field.focus()
      const loaded: Record<string, string>[] = [{ layout: "embedded" }, { open: "" }]
      for (const attributes of loaded) {
        const element = chat(attributes)
        await until(() => find(element, ".home") !== null)
        expect(panel(element).hidden).toBe(false)
        expect(focused(element)).toBeNull()
        expect(document.activeElement).toBe(field)
      }
    })
  })

  describe("staying open across pages", () => {
    const key = "yuva:pk_test:tab"
    const conversation = (id: string, subject: string): ClientConversation => ({
      id,
      kind: "conversation",
      subject,
      status: "open",
      unread: false,
      can_rate: false,
      created_at: at,
    })
    const billing = conversation("c1", "Billing")
    const delivery = conversation("c2", "Delivery")
    const withHelp: ClientInbox = {
      ...inbox,
      help: { url: "https://help.example.com", locales: ["en"], default_locale: "en" },
    }
    const token = (sub: string) => `h.${btoa(JSON.stringify({ sub }))}.s`

    function serve(conversations: ClientConversation[], current: ClientInbox = withHelp): void {
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
        const reply = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
        const help = "GET /client/v1/channels/pk_test/help"
        if (route === "GET /client/v1/channels/pk_test") return reply(200, current)
        if (route === help) return reply(200, { center: {}, collections: [], suggested: [], popular: [] })
        if (route === "GET /client/v1/channels/pk_test/lists") return reply(200, { lists: [] })
        if (route === "POST /client/v1/session") return reply(201, { ...session, inbox: current })
        if (route === "GET /client/v1/session") return reply(200, { ...session, token: undefined, inbox: current })
        if (route === "GET /client/v1/conversations") return reply(200, { items: conversations })
        if (route === "POST /client/v1/conversations/c1/messages") {
          const { body, client_id } = JSON.parse(String(init?.body)) as { body: string; client_id: string }
          return reply(201, message("m9", body, "contact", client_id))
        }
        if (route.endsWith("/messages")) return reply(200, { items: [message("m1", "See the file", "member")] })
        if (route.startsWith("GET /client/v1/conversations/"))
          return reply(404, { error: { code: "not_found", message: "not found" } })
        return reply(204, {})
      }) as typeof fetch
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
    }

    function returning(): void {
      localStorage.setItem(
        "yuva:pk_test",
        JSON.stringify({ visitor_id: "v1", session: { token: "t1", expires_at: session.expires_at, sub: null } })
      )
    }

    const chat = (attributes: Record<string, string> = {}) =>
      mount({ channel: "pk_test", server: "http://yuva.test", locale: "en", ...attributes })
    const reload = (element: YuvaChatElement, attributes?: Record<string, string>) => {
      element.remove()
      return chat(attributes)
    }
    const find = (element: YuvaChatElement, selector: string) => panel(element).querySelector<HTMLElement>(selector)
    const field = (element: YuvaChatElement) => find(element, "textarea") as HTMLTextAreaElement | null
    const type = (element: YuvaChatElement, text: string) => {
      field(element)!.value = text
      field(element)!.dispatchEvent(new Event("input", { bubbles: true }))
    }
    const click = (element: YuvaChatElement, label: string) =>
      [...panel(element).querySelectorAll<HTMLElement>("button")]
        .find((node) => (node.getAttribute("aria-label") ?? node.textContent)?.includes(label))!
        .click()
    const home = async (attributes?: Record<string, string>) => {
      const element = chat(attributes)
      await element.open()
      await until(() => find(element, ".home .primary") !== null)
      return element
    }
    const send = (element: YuvaChatElement) =>
      field(element)!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
    const attach = (element: YuvaChatElement) => {
      const event = new Event("paste", { bubbles: true, cancelable: true })
      const files = [new File(["x"], "passport.pdf", { type: "application/pdf" })]
      field(element)!.dispatchEvent(Object.assign(event, { clipboardData: { files } }))
      expect(find(element, ".chip b")?.textContent).toBe("passport.pdf")
    }
    const answerPosts = (answer: () => Promise<Response>) => {
      const rest = globalThis.fetch
      globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
        init?.method === "POST" && /\/(conversations|messages)$/.test(String(input))
          ? answer()
          : rest(input, init)) as typeof fetch
    }
    const stored = () => JSON.parse(sessionStorage.getItem(key) ?? "null") as Record<string, unknown> | null
    const settled = () => new Promise((resolve) => setTimeout(resolve, 40))

    test("a reload restores the open panel, the conversation and its text without taking focus", async () => {
      serve([billing, delivery])
      returning()
      let element = await home()
      click(element, "All conversations")
      click(element, "Billing")
      type(element, "Where is my")
      expect(stored()).toEqual({
        sub: null,
        open: true,
        view: { kind: "thread", id: "c1" },
        drafts: { c1: "Where is my" },
      })

      const outside = document.createElement("input")
      document.body.append(outside)
      outside.focus()
      element = reload(element)
      await until(() => find(element, ".bubble:not(.greeting)") !== null)
      expect(element.isOpen).toBe(true)
      expect(panel(element).hidden).toBe(false)
      expect(field(element)?.value).toBe("Where is my")
      expect(find(element, ".send")).toHaveProperty("disabled", false)
      expect(find(element, ".bubble:not(.greeting)")?.textContent).toBe("See the file")
      expect(document.activeElement).toBe(outside)
      expect(shadow(element).activeElement).toBeNull()
    })

    test("each conversation keeps its own text, and sending clears it", async () => {
      serve([billing, delivery])
      returning()
      const element = await home()
      click(element, "Start a new conversation")
      type(element, "Something new")
      click(element, "Back")
      click(element, "All conversations")
      click(element, "Billing")
      expect(field(element)?.value).toBe("")
      type(element, "Hello")
      expect(stored()?.drafts).toEqual({ new: "Something new", c1: "Hello" })

      send(element)
      expect(field(element)?.value).toBe("")
      await until(() => !JSON.stringify(stored()?.drafts).includes("Hello"))
      expect(stored()?.drafts).toEqual({ new: "Something new" })
      click(element, "Back")
      click(element, "Start a new conversation")
      expect(field(element)?.value).toBe("Something new")
    })

    test("a closed panel stays closed and opens where it was", async () => {
      serve([billing])
      returning()
      let element = await home()
      click(element, "Continue conversation")
      type(element, "Later")
      element.close()
      await settled()
      element = reload(element)
      await settled()
      expect(element.isOpen).toBe(false)
      await element.open()
      await until(() => find(element, ".bubble:not(.greeting)") !== null)
      expect(field(element)?.value).toBe("Later")
      expect(shadow(element).activeElement).toBe(field(element))
    })

    test("a missing conversation or app restores to Home", async () => {
      const outside = document.createElement("input")
      document.body.append(outside)
      outside.focus()
      const views = [
        { kind: "thread", id: "gone" },
        { kind: "app", app: "roadmap" },
        { kind: "app", app: "subscribe" },
      ]
      for (const view of views) {
        serve([billing])
        returning()
        sessionStorage.setItem(key, JSON.stringify({ sub: null, open: true, view, drafts: { gone: "Lost" } }))
        const element = chat()
        await until(() => find(element, ".home") !== null)
        expect(element.isOpen).toBe(true)
        expect(find(element, ".home")).not.toBeNull()
        expect(stored()?.view).toEqual({ kind: "home" })
        expect(document.activeElement).toBe(outside)
        element.remove()
      }
    })

    test("an app the channel offers is restored", async () => {
      serve([])
      let element = await home()
      await element.openApp("help")
      element = reload(element)
      await until(() => find(element, ".app") !== null)
      expect(find(element, ".app")).not.toBeNull()
      expect(find(element, ".title")?.textContent).toBe("Help center")
      expect(shadow(element).activeElement).toBeNull()
    })

    test("signOut clears it", async () => {
      serve([])
      let element = await home()
      click(element, "Send us a message")
      type(element, "Private")
      attach(element)
      await element.signOut()
      expect(sessionStorage.getItem(key) ?? "").not.toContain("Private")
      await compose(element)
      expect(field(element)?.value).toBe("")
      expect(find(element, ".chip")).toBeNull()
      expect(find(element, ".send")).toHaveProperty("disabled", true)
      element.close()
      await settled()
      element = reload(element)
      await element.signOut()
      expect(sessionStorage.getItem(key)).toBeNull()
    })

    test("another subject clears it, a renewed token of the same one keeps it", async () => {
      serve([])
      let element = await home({ "identity-token": token("ada") })
      click(element, "Send us a message")
      type(element, "From Ada")
      expect(stored()?.sub).toBe("ada")

      element.setIdentityToken(async () => token("ada"))
      await until(() => find(element, "textarea") === null)
      await until(() => field(element) !== null)
      expect(field(element)?.value).toBe("From Ada")

      element = reload(element, { "identity-token": token("grace") })
      await settled()
      expect(element.isOpen).toBe(false)
      expect(sessionStorage.getItem(key) ?? "").not.toContain("From Ada")

      await compose(await element.open().then(() => element))
      type(element, "From Grace")
      attach(element)
      element.setIdentityToken(async () => token("ada"))
      await until(() => find(element, ".home") !== null)
      expect(sessionStorage.getItem(key)).not.toContain("From Grace")
      await compose(element)
      expect(field(element)?.value).toBe("")
      expect(find(element, ".chip")).toBeNull()
      expect(find(element, ".send")).toHaveProperty("disabled", true)
    })

    test("a signed-in visitor's tab waits for a token set after the page load", async () => {
      serve([])
      let element = await home({ "identity-token": token("ada") })
      click(element, "Send us a message")
      type(element, "From Ada")

      element = reload(element)
      await settled()
      expect(element.isOpen).toBe(false)
      expect(field(element)).toBeNull()

      element.setIdentityToken(async () => token("ada"))
      await until(() => field(element) !== null)
      expect(element.isOpen).toBe(true)
      expect(field(element)?.value).toBe("From Ada")
    })

    test("opening and closing the chat before the token arrives keeps the signed-in visitor's text", async () => {
      for (const close of [false, true]) {
        serve([])
        let element = await home({ "identity-token": token("ada") })
        click(element, "Send us a message")
        type(element, "From Ada")

        element = reload(element)
        await settled()
        launcher(element)!.click()
        await until(() => find(element, ".home .primary") !== null)
        expect(sessionStorage.getItem(key)).toContain("From Ada")
        if (close) element.close()
        await settled()

        element.setIdentityToken(async () => token("ada"))
        await settled()
        expect(element.isOpen).toBe(!close)
        if (close) await element.open()
        await until(() => field(element) !== null)
        expect(field(element)?.value).toBe("From Ada")
        expect(stored()).toMatchObject({ sub: "ada", drafts: { new: "From Ada" } })
        element.remove()
        sessionStorage.clear()
      }
    })

    test("text typed before the token arrives replaces the signed-in visitor's stored text", async () => {
      serve([])
      const drafts = { new: "From Ada" }
      sessionStorage.setItem(key, JSON.stringify({ sub: "ada", open: false, view: { kind: "home" }, drafts }))
      const element = await home()
      click(element, "Send us a message")
      expect(field(element)?.value).toBe("")
      expect(stored()?.drafts).toEqual(drafts)
      type(element, "Someone else")
      expect(stored()).toMatchObject({ sub: null, drafts: { new: "Someone else" } })
    })

    test("signing in while typing keeps the text, the file and the screen", async () => {
      serve([])
      const element = await home()
      click(element, "Send us a message")
      type(element, "Before sign-in")
      attach(element)
      element.setIdentityToken(async () => token("ada"))
      await until(() => find(element, "textarea") === null)
      await until(() => field(element) !== null)
      expect(field(element)?.value).toBe("Before sign-in")
      expect(find(element, ".chip b")?.textContent).toBe("passport.pdf")
      expect(stored()).toMatchObject({ sub: "ada", drafts: { new: "Before sign-in" } })

      element.setIdentityToken(null)
      await until(() => find(element, ".home") !== null)
      expect(sessionStorage.getItem(key)).not.toContain("Before sign-in")
    })

    test("a message that could not be sent is back in the composer after a reload", async () => {
      serve([])
      answerPosts(async () => new Response("{}", { status: 500 }))
      let element = await home()
      click(element, "Send us a message")
      type(element, "Is anyone there?")
      send(element)
      await until(() => find(element, ".failed") !== null)
      expect(field(element)?.value).toBe("")
      type(element, "Hello?")

      element = reload(element)
      await until(() => field(element) !== null)
      expect(field(element)?.value).toBe("Is anyone there?\n\nHello?")
    })

    test("every message that failed shows its own state and is sent again on its own, in its place", async () => {
      serve([billing])
      returning()
      const posts: { body: string; client_id: string }[] = []
      const rest = globalThis.fetch
      let offline = false
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method !== "POST" || !String(input).endsWith("/messages")) return rest(input, init)
        const sent = JSON.parse(String(init.body)) as { body: string; client_id: string }
        posts.push(sent)
        if (offline) throw new TypeError("offline")
        const id = `s${posts.length}`
        return new Response(JSON.stringify(message(id, sent.body, "contact", sent.client_id)), { status: 201 })
      }) as typeof fetch
      const element = await home()
      click(element, "Continue conversation")
      await until(() => find(element, ".bubble:not(.greeting)") !== null)
      const say = async (text: string, state: string) => {
        type(element, text)
        send(element)
        await until(() => lines().at(-1)?.startsWith(state) ?? false)
      }
      const lines = () =>
        [...panel(element).querySelectorAll(".mine > *")].map((node) => node.textContent!.replace(/ \d.*/, ""))
      const retries = () => [...panel(element).querySelectorAll<HTMLElement>(".mine .failed button")]

      await say("one", "Sent")
      offline = true
      await say("lost A", "Not sent.")
      await say("lost B", "Not sent.")
      const failed = "Not sent. Retry"
      expect(lines()).toEqual(["one", "lost A", failed, "lost B", failed])

      offline = false
      retries()[0]!.focus()
      retries()[0]!.click()
      expect(lines()).toEqual(["one", "lost A", "Sending…", "lost B", failed])
      expect(shadow(element).activeElement).not.toBe(retries()[0]!)
      await until(() => retries().length === 1 && !lines().includes("Sending…"))
      expect(lines()).toEqual(["one", "lost A", "lost B", failed])
      retries()[0]!.click()
      await until(() => retries().length === 0 && !lines().includes("Sending…"))
      expect(lines()).toEqual(["one", "lost A", "lost B", "Sent"])
      expect(posts.map((post) => post.body)).toEqual(["one", "lost A", "lost B", "lost A", "lost B"])
      expect(posts.slice(3)).toEqual(posts.slice(1, 3))
    })

    test("a message delivered while the identity token is renewed does not come back as a draft", async () => {
      serve([billing])
      returning()
      const reply = Promise.withResolvers<Response>()
      answerPosts(() => reply.promise)
      const element = await home()
      click(element, "Continue conversation")
      type(element, "Hello")
      send(element)
      expect(stored()?.drafts).toEqual({ c1: "Hello" })

      element.setIdentityToken(null)
      await until(() => find(element, "textarea") === null)
      await until(() => field(element) !== null)
      expect(field(element)?.value).toBe("Hello")
      reply.resolve(new Response(JSON.stringify(message("m9", "Hello", "contact")), { status: 201 }))
      await until(() => field(element)?.value === "")
      expect(field(element)?.value).toBe("")
      expect(stored()?.drafts).toEqual({})
    })

    test("a page restored from the back/forward cache takes the tab's latest text", async () => {
      serve([])
      const element = await home()
      click(element, "Send us a message")
      type(element, "half")
      const show = (persisted: boolean) =>
        window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }) as PageTransitionEvent)

      sessionStorage.setItem(key, JSON.stringify({ ...stored(), drafts: { new: "half and more" } }))
      show(false)
      await settled()
      expect(field(element)?.value).toBe("half")
      show(true)
      await until(() => field(element)?.value === "half and more")
      expect(field(element)?.value).toBe("half and more")

      sessionStorage.setItem(key, JSON.stringify({ ...stored(), drafts: {} }))
      show(true)
      await until(() => field(element) === null)
      await until(() => field(element) !== null)
      expect(field(element)?.value).toBe("")
      expect(stored()?.drafts).toEqual({})
    })

    test("the embedded layout restores view and text, takes no focus and opens no launcher elsewhere", async () => {
      serve([])
      const embedded = { layout: "embedded" }
      let element = chat(embedded)
      await compose(element)
      type(element, "Half a question")
      element = reload(element, embedded)
      await until(() => field(element) !== null)
      expect(field(element)?.value).toBe("Half a question")
      expect(shadow(element).activeElement).toBeNull()
      element = reload(element)
      await settled()
      expect(element.isOpen).toBe(false)
    })

    test("keeps at most 65,536 characters of a text", async () => {
      serve([])
      const element = await home()
      click(element, "Send us a message")
      type(element, "a".repeat(70_000))
      expect(stored()?.drafts).toEqual({ new: "a".repeat(65_536) })
      expect(field(element)?.value).toHaveLength(70_000)
    })

    test("without storage the chat works and nothing is restored", async () => {
      const real = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage")!
      Object.defineProperty(globalThis, "sessionStorage", {
        configurable: true,
        get: () => {
          throw new Error("denied")
        },
      })
      try {
        serve([])
        let element = await home()
        click(element, "Send us a message")
        type(element, "Hello")
        click(element, "Back")
        click(element, "Send us a message")
        expect(field(element)?.value).toBe("Hello")
        element = reload(element)
        await settled()
        expect(element.isOpen).toBe(false)
        await element.open()
        await until(() => find(element, ".home") !== null)
        expect(find(element, ".home")).not.toBeNull()
      } finally {
        Object.defineProperty(globalThis, "sessionStorage", real)
      }
    })
  })

  describe("the site's own launch", () => {
    const thread: ClientConversation = {
      id: "c1",
      kind: "conversation",
      subject: "Hello",
      status: "open",
      unread: false,
      can_rate: false,
      created_at: at,
    }
    const names = ["yuva-open", "yuva-close", "yuva-conversation-started", "yuva-message-sent"]
    const seen: [string, unknown][] = []
    const record = (event: Event) => {
      expect(event.bubbles && event.composed).toBe(true)
      seen.push([event.type, (event as CustomEvent).detail])
    }

    beforeEach(() => {
      seen.length = 0
      for (const name of names) document.addEventListener(name, record)
    })
    afterEach(() => {
      for (const name of names) document.removeEventListener(name, record)
    })

    function serve(answer?: (clientId: string) => Promise<Response>): string[] {
      const requests: string[] = []
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
        requests.push(route)
        const reply = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
        if (route === "GET /client/v1/channels/pk_test") return reply(200, inbox)
        if (route === "POST /client/v1/session") return reply(201, session)
        if (route === "GET /client/v1/session") return reply(200, { ...session, token: undefined })
        if (route === "GET /client/v1/conversations") return reply(200, { items: [] })
        if (init?.method === "POST" && /\/(conversations|messages)$/.test(route)) {
          const { body, client_id } = JSON.parse(String(init.body)) as { body: string; client_id: string }
          if (answer) return answer(client_id)
          const sent = message(client_id, body, "contact", client_id)
          return reply(201, route.endsWith("messages") ? sent : { conversation: thread, message: sent })
        }
        return reply(204, {})
      }) as typeof fetch
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
      return requests
    }

    const chat = (attributes: Record<string, string> = {}) =>
      mount({ channel: "pk_test", server: "http://yuva.test", locale: "en", ...attributes })
    const field = (element: YuvaChatElement) => panel(element).querySelector<HTMLTextAreaElement>("textarea")!
    const type = (element: YuvaChatElement, text: string) => {
      field(element).value = text
      field(element).dispatchEvent(new Event("input", { bubbles: true }))
    }
    const send = (element: YuvaChatElement) =>
      field(element).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
    const settled = () => new Promise((resolve) => setTimeout(resolve, 40))

    test("compose opens a new conversation with the text, focused and not sent", async () => {
      const requests = serve()
      const element = chat()
      await element.compose({ text: "I have a question about order 42." })
      expect(element.isOpen).toBe(true)
      expect(field(element).value).toBe("I have a question about order 42.")
      expect(shadow(element).activeElement).toBe(field(element))
      expect(panel(element).querySelector<HTMLButtonElement>(".send")!.disabled).toBe(false)
      await settled()
      expect(requests.some((route) => route.startsWith("POST"))).toBe(false)
      expect(seen).toEqual([["yuva-open", null]])
    })

    test("compose replaces its own untouched text and keeps what the visitor typed", async () => {
      serve()
      const element = chat()
      await element.compose({ text: "About plan A" })
      await element.compose({ text: "About plan B" })
      expect(field(element).value).toBe("About plan B")
      type(element, "My own words")
      await element.compose()
      expect(field(element).value).toBe("My own words")
      await element.compose({ text: "About plan C" })
      await element.compose({ text: "About plan C" })
      expect(field(element).value).toBe("My own words\n\nAbout plan C")
    })

    test("compose replaces its own untouched text after a page load, and only then", async () => {
      serve()
      const reload = async (element: YuvaChatElement) => {
        element.remove()
        await settled()
        return chat()
      }
      let element = chat()
      await element.compose({ text: "About order 42" })
      element = await reload(element)
      await element.compose({ text: "About order 43" })
      expect(field(element).value).toBe("About order 43")
      type(element, "About order 43, the blue one")
      element = await reload(element)
      await element.compose({ text: "About order 44" })
      expect(field(element).value).toBe("About order 43, the blue one\n\nAbout order 44")
    })

    test("composed text survives an identity token that arrives later", async () => {
      serve()
      const token = (sub: string) => `h.${btoa(JSON.stringify({ sub }))}.s`
      sessionStorage.setItem(
        "yuva:pk_test:tab",
        JSON.stringify({ sub: "u1", open: false, view: { kind: "home" }, drafts: {} })
      )
      const element = chat()
      await element.compose({ text: "About plan A" })
      element.setIdentityToken(async () => token("u1"))
      await until(() => sockets.length > 0)
      await settled()
      expect(field(element).value).toBe("About plan A")
    })

    test("a hidden launcher leaves the methods working and gives focus back to the site's button", async () => {
      serve()
      const own = document.createElement("button")
      document.body.append(own)
      const element = chat({ launcher: "hidden" })
      expect(launcher(element)).toBeNull()
      own.focus()
      await element.open()
      await until(() => panel(element).querySelector(".home") !== null)
      expect(launcher(element)).toBeNull()
      expect(panel(element).hidden).toBe(false)
      expect(document.activeElement).toBe(element)

      element.close()
      expect(panel(element).hidden).toBe(true)
      expect(document.activeElement).toBe(own)
      await element.compose({ text: "Hello" })
      expect(field(element).value).toBe("Hello")
      await element.toggle()
      expect(element.isOpen).toBe(false)
    })

    test("the launcher attribute works live without closing the panel or moving focus", async () => {
      serve()
      const element = chat()
      await element.compose({ text: "Hello" })
      element.setAttribute("launcher", "hidden")
      expect(launcher(element)).toBeNull()
      expect(panel(element).hidden).toBe(false)
      expect(shadow(element).activeElement).toBe(field(element))
      element.removeAttribute("launcher")
      expect(launcher(element)?.getAttribute("aria-label")).toBe("Close chat")
      expect(shadow(element).activeElement).toBe(field(element))
    })

    test("events tell when the chat closes, a conversation starts and a message is sent, without content", async () => {
      serve()
      const element = chat()
      await element.compose({ text: "Hello" })
      send(element)
      await until(() => seen.length === 3)
      type(element, "One more thing")
      send(element)
      await until(() => seen.length === 4)
      element.close()
      element.close()
      expect(seen).toEqual([
        ["yuva-open", null],
        ["yuva-conversation-started", { conversationId: "c1" }],
        ["yuva-message-sent", { conversationId: "c1" }],
        ["yuva-message-sent", { conversationId: "c1" }],
        ["yuva-close", null],
      ])
    })

    test("a failed message is reported once, when realtime shows it arrived", async () => {
      let clientId = ""
      serve(async (id) => {
        clientId = id
        throw new TypeError("offline")
      })
      const element = chat()
      await element.compose({ text: "Hello" })
      send(element)
      await until(() => panel(element).textContent?.includes("Not sent.") ?? false)
      await until(() => sockets.length > 0)
      expect(seen.map(([name]) => name)).toEqual(["yuva-open"])

      for (const id of [1, 2])
        sockets[0]!.receive({
          id,
          type: "message.created",
          conversation_id: "c1",
          created_at: at,
          data: message("m1", "Hello", "contact", clientId),
        })
      expect(seen.map(([name]) => name)).toEqual(["yuva-open", "yuva-conversation-started", "yuva-message-sent"])
    })

    test("a chat closed while it loads reports neither open nor close", async () => {
      serve()
      const element = chat()
      const opening = element.open()
      element.close()
      await opening
      await settled()
      expect(seen).toEqual([])
    })

    test("a channel set after the element is on the page resumes the visitor's session", async () => {
      const requests = serve()
      localStorage.setItem(
        "yuva:pk_test",
        JSON.stringify({ visitor_id: "v1", session: { token: "t1", expires_at: session.expires_at, sub: null } })
      )
      const element = mount({ server: "http://yuva.test", locale: "en" })
      element.setAttribute("channel", "pk_test")
      for (let i = 0; i < 150 && sockets.length === 0; i++) await new Promise((resolve) => setTimeout(resolve, 10))
      expect(requests).toContain("GET /client/v1/conversations")
      expect(sockets).toHaveLength(1)
    })

    test("a channel set after the chat was opened and closed draws the new chat", async () => {
      serve()
      const element = mount({ server: "http://yuva.test", locale: "en" })
      await element.open()
      await until(() => panel(element).querySelector(".empty") !== null)
      element.close()
      element.setAttribute("channel", "pk_test")
      await element.compose({ text: "Hello" })
      expect(field(element).value).toBe("Hello")
      expect(panel(element).querySelectorAll(".header")).toHaveLength(1)
      expect(panel(element).querySelector(".empty")).toBeNull()
    })

    test("a channel set while the chat is open or loading draws the new chat in place", async () => {
      const requests = serve()
      for (const drawn of [true, false]) {
        requests.length = 0
        seen.length = 0
        const element = mount({ server: "http://yuva.test", locale: "en" })
        const opening = element.open()
        if (drawn) await until(() => panel(element).querySelector(".empty") !== null)
        element.setAttribute("channel", "pk_test")
        await opening
        await until(() => panel(element).querySelector(".home") !== null)
        expect(panel(element).querySelector(".home")).not.toBeNull()
        expect(panel(element).hidden).toBe(false)
        expect(seen).toEqual([["yuva-open", null]])
        expect(requests.filter((route) => route === "GET /client/v1/channels/pk_test")).toHaveLength(1)
        element.remove()
      }
    })
  })

  describe("pre-chat", () => {
    type PreChat = NonNullable<ClientInbox["chat"]["pre_chat"]>
    const both: PreChat = { name: "required", email: "optional", timing: "before_first_message" }
    const after: PreChat = { ...both, timing: "after_first_message" }
    const nameless = { id: "k1", name: "", identified: false }
    const thread: ClientConversation = {
      id: "c1",
      kind: "conversation",
      subject: "Hello",
      status: "open",
      unread: false,
      can_rate: false,
      created_at: at,
    }
    const withForm = (pre_chat?: PreChat, chat: Partial<ClientInbox["chat"]> = {}): ClientInbox => ({
      ...inbox,
      chat: { ...inbox.chat, pre_chat, ...chat },
    })
    let puts: unknown[] = []

    function serve(
      current: ClientInbox,
      {
        contact = nameless,
        started = false,
        put = () => [200, { ...nameless, ...(puts.at(-1) as object) }],
      }: {
        contact?: ClientSession["contact"]
        started?: boolean
        put?: () => [number, unknown] | Promise<[number, unknown]>
      } = {}
    ): string[] {
      const requests: string[] = []
      puts = []
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
        requests.push(route)
        const reply = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
        const own = { ...session, contact, inbox: current }
        if (route === "GET /client/v1/channels/pk_test") return reply(200, current)
        if (route === "POST /client/v1/session") return reply(201, own)
        if (route === "GET /client/v1/session") return reply(200, { ...own, token: undefined })
        if (route === "GET /client/v1/conversations") return reply(200, { items: started ? [thread] : [] })
        if (route === "GET /client/v1/conversations/c1/messages")
          return reply(200, { items: [message("m1", "Hello", "contact")] })
        if (route === "PUT /client/v1/contact") {
          puts.push(JSON.parse(String(init?.body)))
          return reply(...(await put()))
        }
        if (init?.method === "POST" && /\/(conversations|messages)$/.test(route)) {
          const { body, client_id } = JSON.parse(String(init.body)) as { body: string; client_id: string }
          const sent = message(client_id, body, "contact", client_id)
          return reply(201, route.endsWith("messages") ? sent : { conversation: thread, message: sent })
        }
        return reply(204, {})
      }) as typeof fetch
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
      if (started || contact !== nameless)
        localStorage.setItem(
          "yuva:pk_test",
          JSON.stringify({ visitor_id: "v1", session: { token: "t1", expires_at: session.expires_at, sub: null } })
        )
      return requests
    }

    async function chat(): Promise<YuvaChatElement> {
      const element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale: "en" })
      await compose(element)
      return element
    }
    const find = <T extends HTMLElement>(element: YuvaChatElement, selector: string) =>
      panel(element).querySelector<T>(selector)
    const card = (element: YuvaChatElement) => find(element, ".details:not([hidden])")
    const inputs = (element: YuvaChatElement) => [
      ...panel(element).querySelectorAll<HTMLInputElement>(".details:not([hidden]) label:not([hidden]) input"),
    ]
    const labels = (element: YuvaChatElement) =>
      [...(card(element)?.querySelectorAll("label:not([hidden]) span") ?? [])].map((label) => label.textContent)
    const errors = (element: YuvaChatElement) =>
      [...(card(element)?.querySelectorAll(".error:not([hidden])") ?? [])].map((error) => error.textContent)
    const field = (element: YuvaChatElement) => find<HTMLTextAreaElement>(element, "textarea")!
    const button = (element: YuvaChatElement) => find<HTMLButtonElement>(element, ".send")!
    const type = (input: HTMLInputElement | HTMLTextAreaElement, text: string) => {
      input.value = text
      input.dispatchEvent(new Event("input", { bubbles: true }))
    }
    const enter = (element: YuvaChatElement) =>
      field(element).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
    const press = (element: YuvaChatElement, label: string) =>
      [...card(element)!.querySelectorAll("button")].find((b) => !b.hidden && b.textContent === label)!.click()
    const posts = (requests: string[]) => requests.filter((route) => /^(POST|PUT)/.test(route))
    const settled = () => new Promise((resolve) => setTimeout(resolve, 40))

    test("asks above the composer and sends the details just before the first message", async () => {
      const requests = serve(withForm({ ...both, email: "required" }))
      const element = await chat()
      expect(find(element, ".composer")!.contains(card(element))).toBe(true)
      expect(labels(element)).toEqual(["Your name", "E-mail address"])
      type(field(element), "Hello")
      expect(button(element).disabled).toBe(true)
      type(inputs(element)[0]!, " Ada ")
      type(inputs(element)[1]!, "ada")
      expect(button(element).disabled).toBe(true)
      inputs(element)[1]!.dispatchEvent(new Event("change", { bubbles: true }))
      expect(errors(element)).toEqual(["Enter a valid e-mail address."])
      type(inputs(element)[1]!, "ada@example.com")
      expect(errors(element)).toEqual([])
      expect(button(element).disabled).toBe(false)
      await settled()
      expect(posts(requests)).toEqual([])

      button(element).click()
      await until(() => requests.includes("POST /client/v1/conversations"))
      await settled()
      expect(posts(requests)).toEqual([
        "POST /client/v1/session",
        "PUT /client/v1/contact",
        "POST /client/v1/conversations",
      ])
      expect(puts).toEqual([{ name: "Ada", email: "ada@example.com" }])
      expect(card(element)).toBeNull()
      expect(field(element).value).toBe("")
      expect(find(element, ".mine .bubble")?.textContent).toBe("Hello")
    })

    test("Enter names what is missing and sends nothing; empty optional fields are left out", async () => {
      const requests = serve(withForm(both))
      const element = await chat()
      expect(labels(element)).toEqual(["Your name", "E-mail address (optional)"])
      type(field(element), "Hello")
      enter(element)
      await settled()
      expect(errors(element)).toEqual(["Enter your name."])
      expect(inputs(element)[0]!.getAttribute("aria-invalid")).toBe("true")
      expect(shadow(element).activeElement).toBe(inputs(element)[0]!)
      expect(posts(requests)).toEqual([])

      type(inputs(element)[0]!, "Ada")
      type(inputs(element)[1]!, "ada@")
      enter(element)
      await settled()
      expect(errors(element)).toEqual(["Enter a valid e-mail address."])
      expect(posts(requests)).toEqual([])
      type(inputs(element)[1]!, "")
      enter(element)
      await until(() => requests.includes("POST /client/v1/conversations"))
      expect(puts).toEqual([{ name: "Ada" }])
    })

    test("optional fields left empty send the message alone", async () => {
      const requests = serve(withForm({ ...both, name: "optional" }))
      const element = await chat()
      type(field(element), "Hello")
      expect(button(element).disabled).toBe(false)
      enter(element)
      await until(() => requests.includes("POST /client/v1/conversations"))
      await settled()
      expect(puts).toEqual([])
      expect(card(element)).toBeNull()
    })

    test("holds the message while saving, and keeps it with the reason when saving fails", async () => {
      let answer = (_: [number, unknown]) => {}
      const requests = serve(withForm(both), { put: () => new Promise((resolve) => (answer = resolve)) })
      const element = await chat()
      type(field(element), "Hello")
      type(inputs(element)[0]!, "Ada")
      const replies: [number, string, string][] = [
        [503, "unavailable", "Could not save your details. Try again."],
        [429, "rate_limited", "Too many attempts. Wait a moment and try again."],
      ]
      for (const [status, code, text] of replies) {
        const before = puts.length
        enter(element)
        await until(() => puts.length > before)
        enter(element)
        expect(card(element)!.getAttribute("aria-busy")).toBe("true")
        expect(button(element).disabled).toBe(true)
        expect(field(element).readOnly).toBe(true)
        answer([status, { code }])
        await until(() => errors(element).length > 0)
        expect(errors(element)).toEqual([text])
        expect(puts).toHaveLength(before + 1)
        expect(field(element).value).toBe("Hello")
        expect(field(element).readOnly).toBe(false)
        expect(inputs(element)[0]!.value).toBe("Ada")
      }
      expect(requests).not.toContain("POST /client/v1/conversations")
    })

    test("a visitor who goes Home while saving still sends the message, once", async () => {
      let answer = (_: [number, unknown]) => {}
      const requests = serve(withForm(both), { put: () => new Promise((resolve) => (answer = resolve)) })
      const element = await chat()
      type(field(element), "Hello")
      type(inputs(element)[0]!, "Ada")
      enter(element)
      await until(() => puts.length > 0)
      find(element, 'button[aria-label="Back"]')!.click()
      answer([200, { ...nameless, name: "Ada" }])
      await until(() => requests.includes("POST /client/v1/conversations"))
      await settled()
      expect(requests.filter((route) => route === "POST /client/v1/conversations")).toHaveLength(1)
      expect(JSON.parse(sessionStorage.getItem("yuva:pk_test:tab")!).drafts).toEqual({})
    })

    test("403 forbidden drops the card and sends the message", async () => {
      const requests = serve(withForm(both), { put: () => [403, { code: "forbidden" }] })
      const element = await chat()
      type(field(element), "Hello")
      type(inputs(element)[0]!, "Ada")
      enter(element)
      await until(() => requests.includes("POST /client/v1/conversations"))
      await settled()
      expect(card(element)).toBeNull()
      expect(find(element, ".mine .bubble")?.textContent).toBe("Hello")
    })

    test("after the first message a required field holds further messages until it is saved", async () => {
      const requests = serve(withForm(after))
      const element = await chat()
      expect(card(element)).toBeNull()
      type(field(element), "Hello")
      enter(element)
      await until(() => requests.includes("POST /client/v1/conversations"))
      await settled()
      expect(find(element, ".scroll")!.contains(card(element))).toBe(true)
      const labelled = [...card(element)!.querySelectorAll("button")].filter((b) => !b.hidden)
      expect(labelled.map((b) => b.textContent)).toEqual(["Save"])
      type(field(element), "Anyone?")
      expect(button(element).disabled).toBe(true)
      enter(element)
      await settled()
      expect(errors(element)).toEqual(["Enter your name."])
      expect(requests).not.toContain("POST /client/v1/conversations/c1/messages")

      type(inputs(element)[0]!, "Ada")
      press(element, "Save")
      await until(() => card(element) === null)
      await settled()
      expect(puts).toEqual([{ name: "Ada" }])
      expect(card(element)).toBeNull()
      expect(field(element).value).toBe("Anyone?")
      expect(button(element).disabled).toBe(false)
      enter(element)
      await until(() => requests.includes("POST /client/v1/conversations/c1/messages"))
      expect(requests).toContain("POST /client/v1/conversations/c1/messages")
    })

    test("Skip hides optional fields for the tab, and only once there is a first message", async () => {
      serve(withForm({ ...after, name: "optional" }), { started: true })
      const open = async () => {
        const element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale: "en" })
        await until(() => find(element, ".home, .scroll") !== null)
        if (find(element, ".home")) find(element, '[data-key="c1"], .item, .home button')!.click()
        await until(() => find(element, ".mine .bubble") !== null)
        return element
      }
      let element = await open()
      expect(labels(element)).toEqual(["Your name (optional)", "E-mail address (optional)"])
      type(field(element), "More")
      expect(button(element).disabled).toBe(false)
      press(element, "Skip")
      expect(card(element)).toBeNull()
      element.remove()
      element = await open()
      await settled()
      expect(card(element)).toBeNull()
    })

    test("never asks a signed-in contact or for what is known", async () => {
      const asked = withForm({ ...both, email: "required" })
      const cases: [ClientSession["contact"], string[]][] = [
        [{ id: "k1", name: "", identified: true }, []],
        [{ id: "k1", name: "Ada", typed_email: "ada@example.com", identified: false }, []],
        [{ id: "k1", name: "Ada", identified: false }, ["E-mail address"]],
        [{ id: "k1", name: "", email: "ada@example.com", identified: false }, ["Your name"]],
      ]
      for (const [contact, expected] of cases) {
        serve(asked, { contact })
        const element = await chat()
        expect(labels(element)).toEqual(expected)
        element.remove()
        sessionStorage.clear()
      }
    })

    test("ask_email_offline does not ask for a known address, and never beside the pre-chat card", async () => {
      const offline = { ask_email_offline: true }
      const ask = "Nobody is available right now."
      const away = (pre_chat?: PreChat) => ({ ...withForm(pre_chat, offline), open_now: false })
      const cases: [ClientInbox, ClientSession["contact"], boolean][] = [
        [away(), nameless, true],
        [away(), { ...nameless, typed_email: "ada@example.com" }, false],
        [away(after), nameless, false],
      ]
      for (const [current, contact, asks] of cases) {
        const requests = serve(current, { contact })
        const element = await chat()
        type(field(element), "Hello")
        enter(element)
        await until(() => requests.includes("POST /client/v1/conversations"))
        await settled()
        expect(panel(element).textContent!.includes(ask)).toBe(asks)
        element.remove()
        sessionStorage.clear()
        localStorage.clear()
      }
    })

    test("shows no form when the setting is off", async () => {
      const requests = serve(withForm())
      const element = await chat()
      expect(card(element)).toBeNull()
      type(field(element), "Hello")
      expect(button(element).disabled).toBe(false)
      enter(element)
      await until(() => requests.includes("POST /client/v1/conversations"))
      await settled()
      expect(card(element)).toBeNull()
      expect(puts).toEqual([])
    })
  })

  describe("AI agent", () => {
    type Ai = NonNullable<ClientInbox["ai"]>
    const ai: Ai = { name: "Luna", now: true, ask_consent: false, privacy_url: "https://shop.example.com/privacy" }
    const agent = { type: "bot", ai: true, name: "Luna" } as const
    const thread: ClientConversation = {
      id: "c1",
      kind: "conversation",
      subject: "Hello",
      status: "open",
      unread: false,
      can_rate: false,
      created_at: at,
    }
    let sent: Record<string, unknown>[] = []
    let fail = false

    function serve(settings: Ai | undefined, started?: Partial<ClientConversation>): void {
      sent = []
      fail = false
      const current = { ...inbox, ai: settings, chat: { ...inbox.chat, reply_preview: true } }
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
        const reply = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
        if (route === "GET /client/v1/channels/pk_test") return reply(200, current)
        if (route === "POST /client/v1/session") return reply(201, { ...session, inbox: current })
        if (route === "GET /client/v1/session") return reply(200, { ...session, token: undefined, inbox: current })
        if (route === "GET /client/v1/conversations")
          return reply(200, { items: started ? [{ ...thread, ...started }] : [] })
        if (route === "GET /client/v1/conversations/c1/messages")
          return reply(200, { items: [message("m1", "Hello", "contact")] })
        if (init?.method === "POST" && /\/(conversations|messages)$/.test(route)) {
          const body = JSON.parse(String(init.body)) as Record<string, string>
          sent.push(body)
          if (fail) return reply(500, { code: "internal" })
          const stored = message(`s${sent.length}`, body.body!, "contact", body.client_id)
          return reply(201, route.endsWith("messages") ? stored : { conversation: thread, message: stored })
        }
        return reply(204, {})
      }) as typeof fetch
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
      if (started)
        localStorage.setItem(
          "yuva:pk_test",
          JSON.stringify({ visitor_id: "v1", session: { token: "t1", expires_at: session.expires_at, sub: null } })
        )
    }

    const open = async (locale = "en") => {
      const element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale })
      await compose(element)
      return element
    }
    const openThread = async (locale = "en") => {
      const element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale })
      await until(() => find(element, ".item") !== null && sockets.length > 0)
      find(element, ".item")!.click()
      await until(() => find(element, ".mine .bubble") !== null)
      return element
    }
    const find = <T extends HTMLElement>(element: YuvaChatElement, selector: string) =>
      panel(element).querySelector<T>(selector)
    const intro = (element: YuvaChatElement) => find(element, ".ai-intro:not([hidden])")
    const person = (element: YuvaChatElement) => find(element, ".person:not([hidden])")
    const field = (element: YuvaChatElement) => find<HTMLTextAreaElement>(element, "textarea")!
    const choice = (element: YuvaChatElement, label: string) =>
      [...intro(element)!.querySelectorAll("button")].find((button) => button.textContent === label)!
    const send = async (element: YuvaChatElement, text: string) => {
      const count = sent.length
      field(element).value = text
      field(element).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
      await until(() => sent.length > count)
      await settled()
    }
    const settled = () => new Promise((resolve) => setTimeout(resolve, 40))
    const update = (ai_handling?: boolean) =>
      sockets.at(-1)!.receive({
        id: 1,
        type: "conversation.updated",
        conversation_id: "c1",
        created_at: at,
        data: { id: "c1", status: "open", can_rate: false, updated_at: at, ai_handling },
      })

    test("a line with the privacy link stands before the first message and describes the message box", async () => {
      serve(ai)
      const element = await open()
      expect(intro(element)?.textContent).toBe("An AI agent answers first. Privacy policy")
      expect(intro(element)!.querySelector("a")!.href).toBe("https://shop.example.com/privacy")
      expect(intro(element)!.querySelector("button")).toBeNull()
      const described = field(element).getAttribute("aria-describedby")!
      expect(shadow(element).getElementById(described)?.textContent).toContain("An AI agent answers first.")
      await send(element, "Hello")
      expect(intro(element)).toBeNull()
      expect(field(element).hasAttribute("aria-describedby")).toBe(false)
      expect(sent[0]).not.toHaveProperty("ai_consent")
      expect(sent[0]).not.toHaveProperty("ask_person")
    })

    test("no line without the agent, outside its hours, or for a link that is not http", async () => {
      for (const settings of [undefined, { ...ai, now: false }]) {
        serve(settings)
        const element = await open()
        expect(intro(element)).toBeNull()
        element.remove()
        sessionStorage.clear()
      }
      serve({ ...ai, privacy_url: "javascript:alert(1)" })
      expect(intro(await open())!.querySelector("a")).toBeNull()
    })

    test("the consent card sends the choice with the first message only", async () => {
      for (const [label, field_, other] of [
        ["Ask the AI agent", "ai_consent", "ask_person"],
        ["Talk to a person", "ask_person", "ai_consent"],
      ] as const) {
        serve({ ...ai, ask_consent: true })
        const element = await open()
        expect(intro(element)!.getAttribute("role")).toBe("group")
        choice(element, label).click()
        expect(sent).toEqual([])
        expect(choice(element, label).getAttribute("aria-pressed")).toBe("true")
        expect(shadow(element).activeElement).toBe(field(element))
        await send(element, "Hello")
        expect(sent[0]).toMatchObject({ body: "Hello", [field_]: true })
        expect(sent[0]).not.toHaveProperty(other)
        expect(intro(element)).toBeNull()
        await send(element, "And one more")
        expect(sent[1]).not.toHaveProperty(field_)
        element.remove()
        sessionStorage.clear()
        localStorage.clear()
      }
    })

    test("a message sent without a choice carries no consent, and a changed choice counts", async () => {
      serve({ ...ai, ask_consent: true })
      const first = await open()
      await send(first, "Hello")
      expect(sent[0]).not.toHaveProperty("ai_consent")
      expect(sent[0]).not.toHaveProperty("ask_person")
      first.remove()
      sessionStorage.clear()
      localStorage.clear()

      serve({ ...ai, ask_consent: true })
      const second = await open()
      choice(second, "Ask the AI agent").click()
      choice(second, "Talk to a person").click()
      expect(choice(second, "Ask the AI agent").getAttribute("aria-pressed")).toBe("false")
      await send(second, "Hello")
      expect(sent[0]).toMatchObject({ ask_person: true })
      expect(sent[0]).not.toHaveProperty("ai_consent")
    })

    test("Talk to a person sends the localized message once, keeps typed text and gives focus to the box", async () => {
      serve(ai, { ai_handling: true })
      const element = await openThread("tr")
      expect(person(element)?.textContent).toBe("Bir kişiyle görüş")
      field(element).value = "Half a sentence"
      field(element).dispatchEvent(new Event("input", { bubbles: true }))
      person(element)!.focus()
      person(element)!.click()
      expect(person(element)).toBeNull()
      expect(shadow(element).activeElement).toBe(field(element))
      await until(() => sent.length > 0)
      await settled()
      expect(sent).toHaveLength(1)
      expect(sent[0]).toMatchObject({ body: "Bir kişiyle görüşmek istiyorum.", ask_person: true })
      expect(field(element).value).toBe("Half a sentence")
      expect(person(element)).toBeNull()
    })

    test("a request that failed is sent again as a request for a person", async () => {
      serve(ai, { ai_handling: true })
      const element = await openThread()
      fail = true
      person(element)!.click()
      await until(() => find(element, ".meta.failed button") !== null)
      expect(person(element)).toBeNull()
      fail = false
      find(element, ".meta.failed button")!.click()
      await until(() => sent.length > 1)
      expect(sent[1]).toEqual(sent[0]!)
      expect(sent[1]).toMatchObject({ ask_person: true })
    })

    const token = (sub: string) => `h.${btoa(JSON.stringify({ sub }))}.s`
    const hold = (path: string) => {
      const answer = Promise.withResolvers<void>()
      const rest = globalThis.fetch
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const response = await rest(input, init)
        if (init?.method !== "GET" && String(input).endsWith(path)) await answer.promise
        return response
      }) as typeof fetch
      return answer.resolve
    }
    const press = (element: YuvaChatElement, label: string) =>
      [...panel(element).querySelectorAll<HTMLElement>("button")]
        .find((button) => (button.getAttribute("aria-label") ?? button.textContent)?.includes(label))!
        .click()

    test("a first message answered after another visitor came does not land in their chat", async () => {
      serve({ ...ai, ask_consent: true })
      const element = mount({
        layout: "embedded",
        channel: "pk_test",
        server: "http://yuva.test",
        locale: "en",
        "identity-token": token("ada"),
      })
      const started: string[] = []
      element.addEventListener("yuva-conversation-started", () => started.push("c1"))
      await compose(element)
      const release = hold("/conversations")
      choice(element, "Ask the AI agent").click()
      await send(element, "From Ada")
      element.setIdentityToken(async () => token("grace"))
      await until(() => find(element, ".home") !== null)
      await compose(element)
      choice(element, "Talk to a person").click()
      release()
      await settled()
      expect(panel(element).textContent).not.toContain("From Ada")
      expect(field(element).value).toBe("")
      expect(choice(element, "Talk to a person").getAttribute("aria-pressed")).toBe("true")
      expect(started).toEqual([])
      await send(element, "From Grace")
      expect(sent).toHaveLength(2)
      expect(sent[1]).toMatchObject({ body: "From Grace", ask_person: true })
    })

    test("a second message waits until the first one has made the conversation", async () => {
      serve({ ...ai, ask_consent: true })
      const element = await open()
      const release = hold("/conversations")
      choice(element, "Ask the AI agent").click()
      await send(element, "Hello")
      sockets.at(-1)?.receive({
        id: 1,
        type: "message.created",
        conversation_id: "c1",
        created_at: at,
        data: message("s1", "Hello", "contact", String(sent[0]!.client_id)),
      })
      field(element).value = "And more"
      field(element).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
      await settled()
      expect(sent).toHaveLength(1)
      expect(field(element).value).toBe("And more")
      release()
      await settled()
      await send(element, "And more")
      expect(sent[1]).not.toHaveProperty("ai_consent")
      expect(panel(element).querySelectorAll(".mine .bubble")).toHaveLength(2)
    })

    test("the choice cannot change while the details of the first message are saved", async () => {
      serve({ ...ai, ask_consent: true })
      const rest = globalThis.fetch
      const pre_chat = { name: "required", email: "off", timing: "before_first_message" } as const
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const response = await rest(input, init)
        if (!/\/(channels\/pk_test|session)$/.test(String(input))) return response
        const body = (await response.json()) as { inbox?: ClientInbox; chat?: object }
        if (body.inbox) body.inbox = { ...body.inbox, chat: { ...body.inbox.chat, pre_chat } }
        else body.chat = { ...body.chat, pre_chat }
        return new Response(JSON.stringify(body), { status: response.status })
      }) as typeof fetch
      const release = hold("/contact")
      const element = await open()
      choice(element, "Ask the AI agent").click()
      const name = find<HTMLInputElement>(element, "input[autocomplete=name]")!
      name.value = "Ada"
      name.dispatchEvent(new Event("input", { bubbles: true }))
      field(element).value = "Hello"
      field(element).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
      await settled()
      expect(sent).toEqual([])
      expect(choice(element, "Talk to a person")).toHaveProperty("disabled", true)
      release()
      await until(() => sent.length > 0)
      expect(sent[0]).toMatchObject({ ai_consent: true })
    })

    test("a choice left behind does not count for a new conversation", async () => {
      serve({ ...ai, ask_consent: true })
      const element = await open()
      choice(element, "Ask the AI agent").click()
      press(element, "Back")
      await compose(element)
      expect(choice(element, "Ask the AI agent").getAttribute("aria-pressed")).toBe("false")
      await send(element, "Hello")
      expect(sent[0]).not.toHaveProperty("ai_consent")
    })

    test("the button follows ai_handling, and a server without the field shows none", async () => {
      serve(ai, {})
      const element = await openThread()
      expect(person(element)).toBeNull()
      update()
      expect(person(element)).toBeNull()
      update(true)
      expect(person(element)?.textContent).toBe("Talk to a person")
      update()
      expect(person(element)).not.toBeNull()
      update(false)
      expect(person(element)).toBeNull()
    })

    test("its typing and messages carry the label, another bot's do not", async () => {
      serve(ai, { ai_handling: true })
      const element = await openThread()
      const socket = sockets.at(-1)!
      const data = { conversation_id: "c1", typing: true, author: agent }
      socket.receive({ type: "typing", conversation_id: "c1", created_at: at, data })
      expect(find(element, ".typing .sr")?.textContent).toBe("Luna (AI) is typing…")
      expect(find(element, ".typing .ai")?.textContent).toBe("AI")

      const arrive = (id: string, author: ClientMessage["author"]) =>
        socket.receive({
          id: 2,
          type: "message.created",
          conversation_id: "c1",
          created_at: at,
          data: { ...message(id, "Open the invoice page.", "member"), author },
        })
      arrive("m2", agent)
      expect(find(element, ".typing")).toBeNull()
      expect(shadow(element).querySelector('[aria-live="polite"].sr')?.textContent).toBe(
        "Luna (AI): Open the invoice page."
      )
      arrive("m3", { type: "bot", name: "Luna" })
      const authors = [...panel(element).querySelectorAll(".author")]
      expect(authors.map((author) => author.textContent)).toEqual(["Luna AI", "Luna"])
      expect(authors.map((author) => author.querySelector(".ai") !== null)).toEqual([true, false])
    })
  })

  describe("replies while away", () => {
    const key = "yuva:pk_test:replies"
    const conversation = (id: string, unread = false, last = "m1"): ClientConversation => ({
      id,
      kind: "conversation",
      subject: id,
      status: "open",
      unread,
      can_rate: false,
      created_at: at,
      last_message: { id: last, author_type: "member", text: "Earlier", created_at: at },
      last_message_at: at,
    })
    const minute = (n: number) => `2026-10-13T10:${String(n).padStart(2, "0")}:00Z`
    const reply = (id: string, body: string, n: number, more: Partial<ClientMessage> = {}): ClientMessage => ({
      ...message(id, body, "member"),
      created_at: minute(n),
      ...more,
    })
    const withChat = (chat: Partial<ClientInbox["chat"]>): ClientInbox => ({
      ...inbox,
      chat: { ...inbox.chat, reply_preview: true, ...chat },
    })
    const latest: Record<string, ClientMessage> = {}
    let read: string[] = []

    function serve(conversations: ClientConversation[], current = withChat({})): void {
      read = []
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
        const reply = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
        if (route === "GET /client/v1/channels/pk_test") return reply(200, current)
        if (route === "GET /client/v1/session") return reply(200, { ...session, token: undefined, inbox: current })
        if (route === "GET /client/v1/conversations") return reply(200, { items: conversations })
        const id = route.split("/")[4]!
        if (route.endsWith("/messages")) return reply(200, { items: latest[id] ? [latest[id]] : [] })
        if (route.endsWith("/read")) {
          read.push(id)
          return reply(200, {})
        }
        return reply(204, {})
      }) as typeof fetch
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
      localStorage.setItem(
        "yuva:pk_test",
        JSON.stringify({ visitor_id: "v1", session: { token: "t1", expires_at: session.expires_at, sub: null } })
      )
    }

    const settled = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms))
    async function tab(attributes: Record<string, string> = {}): Promise<[YuvaChatElement, FakeSocket]> {
      const before = sockets.length
      const element = mount({ channel: "pk_test", server: "http://yuva.test", locale: "en", ...attributes })
      for (let i = 0; i < 200 && sockets.length === before; i++) await settled(10)
      await settled()
      return [element, sockets.at(-1)!]
    }
    const receive = (socket: FakeSocket, data: ClientMessage, type: "message.created" | "message.redacted") =>
      socket.receive({ id: 1, type, conversation_id: data.conversation_id, created_at: data.created_at, data })
    const arrive = (socket: FakeSocket, data: ClientMessage) => receive(socket, data, "message.created")
    const bubble = (element: YuvaChatElement) => shadow(element).querySelector<HTMLElement>(".reply:not([hidden])")
    const text = (element: YuvaChatElement) =>
      [".reply-name", ".reply-text"].map((part) => bubble(element)?.querySelector(part)?.textContent)
    const dismiss = (element: YuvaChatElement) =>
      bubble(element)!.querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]')!
    const elsewhere = (state: "dismissed" | "read", when: string) => {
      const value = JSON.stringify({ marks: { c1: { at: when, state } } })
      localStorage.setItem(key, value)
      window.dispatchEvent(new StorageEvent("storage", { key, newValue: value }))
    }
    const show = (state: "visible" | "hidden") => {
      Object.defineProperty(document, "visibilityState", { value: state, configurable: true })
      document.dispatchEvent(new Event("visibilitychange"))
    }

    afterEach(() => {
      document.body.replaceChildren()
      Reflect.deleteProperty(document, "visibilityState")
      for (const id of Object.keys(latest)) delete latest[id]
    })

    test("previews the newest reply before the launcher without taking focus, and says it politely", async () => {
      serve([conversation("c1"), conversation("c2")])
      const outside = document.createElement("input")
      document.body.append(outside)
      outside.focus()
      const [element, socket] = await tab()
      expect(bubble(element)).toBeNull()

      arrive(socket, reply("m2", "Your **refund** is\n\non its way", 1))
      await until(() => bubble(element) !== null)
      expect(text(element)).toEqual(["Ada", "Your refund is on its way"])
      const live = shadow(element).querySelector('.sr[aria-live="polite"]')!
      expect(live.closest(".panel")).toBeNull()
      expect(live.textContent).toBe("Ada: Your refund is on its way")
      expect(document.activeElement).toBe(outside)
      const before = bubble(element)!.compareDocumentPosition(launcher(element)!)
      expect(before & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

      arrive(
        socket,
        reply("m3", "", 2, {
          conversation_id: "c2",
          author: { type: "bot" },
          attachments: [{ id: "f1", filename: "a.pdf", content_type: "application/pdf", size: 1, inline: false }],
        })
      )
      await until(() => text(element)[1] === "Attachment")
      expect(text(element)).toEqual(["Support", "Attachment"])
      expect(shadow(element).querySelectorAll(".reply")).toHaveLength(1)
    })

    test("opens the conversation of the reply", async () => {
      serve([conversation("c1"), conversation("c2")])
      const [element, socket] = await tab()
      latest.c2 = reply("m2", "About your order", 1, { conversation_id: "c2" })
      arrive(socket, latest.c2)
      await until(() => bubble(element) !== null)
      bubble(element)!.querySelector<HTMLButtonElement>(".reply-open")!.click()
      await until(() => panel(element).querySelector(".bubble:not(.greeting)") !== null)
      expect(element.isOpen).toBe(true)
      expect(panel(element).querySelector(".bubble:not(.greeting)")?.textContent).toBe("About your order")
      expect(shadow(element).activeElement).toBe(panel(element).querySelector("textarea"))
      expect(bubble(element)).toBeNull()
      await until(() => read.length > 0)
      expect(read).toEqual(["c2"])
      element.close()
      await settled()
      expect(bubble(element)).toBeNull()
    })

    test("a dismissal hands focus to the launcher and holds until the next reply", async () => {
      serve([conversation("c1")])
      const [element, socket] = await tab()
      arrive(socket, reply("m2", "First", 1))
      await until(() => bubble(element) !== null)
      dismiss(element).focus()
      dismiss(element).click()
      expect(bubble(element)).toBeNull()
      expect(shadow(element).activeElement).toBe(launcher(element))
      expect(element.unread).toBe(1)
      arrive(socket, reply("m3", "Second", 2))
      await until(() => bubble(element) !== null)
      expect(text(element)[1]).toBe("Second")
    })

    test("a reply that is removed, or read or dismissed in another tab, hides", async () => {
      serve([conversation("c1")])
      const [element, socket] = await tab()
      arrive(socket, reply("m2", "One", 1))
      await until(() => bubble(element) !== null)
      receive(socket, reply("m2", "", 1, { redacted: true }), "message.redacted")
      expect(bubble(element)).toBeNull()

      arrive(socket, reply("m3", "Two", 2))
      await until(() => bubble(element) !== null)
      elsewhere("dismissed", minute(2))
      expect(bubble(element)).toBeNull()
      expect(element.unread).toBe(1)

      arrive(socket, reply("m4", "Three", 3))
      await until(() => bubble(element) !== null)
      elsewhere("read", minute(2))
      expect(bubble(element)).not.toBeNull()
      elsewhere("read", minute(3))
      expect(bubble(element)).toBeNull()
      expect(element.unread).toBe(0)

      arrive(socket, reply("m5", "Four", 4))
      await until(() => bubble(element) !== null)
      socket.receive({
        id: 9,
        type: "conversation.removed",
        conversation_id: "c1",
        created_at: minute(5),
        data: { id: "c1" },
      })
      expect(bubble(element)).toBeNull()
    })

    test("a page load previews an unread conversation once", async () => {
      serve([conversation("c1", true)])
      latest.c1 = reply("m1", "While you were gone", 0)
      let [element] = await tab()
      await until(() => bubble(element) !== null)
      expect(text(element)).toEqual(["Ada", "While you were gone"])
      element.remove()
      ;[element] = await tab()
      await settled()
      expect(element.unread).toBe(1)
      expect(bubble(element)).toBeNull()
    })

    test("shows no preview when it is off, the launcher is hidden or the chat is open", async () => {
      serve([conversation("c1")], withChat({ reply_preview: false }))
      let [element, socket] = await tab()
      arrive(socket, reply("m2", "Hello", 1))
      await settled()
      expect(element.unread).toBe(1)
      expect(bubble(element)).toBeNull()
      element.remove()

      serve([conversation("c1")])
      ;[element, socket] = await tab({ launcher: "hidden" })
      arrive(socket, reply("m2", "Hello", 1))
      await settled()
      expect(bubble(element)).toBeNull()
      element.remove()
      ;[element, socket] = await tab()
      await element.open()
      arrive(socket, reply("m2", "Hello", 1))
      await settled()
      expect(bubble(element)).toBeNull()
    })

    test("counts unread conversations in the title of a hidden page and keeps the page's own title", async () => {
      document.title = "Pricing"
      serve([conversation("c1"), conversation("c2")])
      const [element, socket] = await tab()
      arrive(socket, reply("m2", "One", 1))
      expect(document.title).toBe("Pricing")
      show("hidden")
      expect(document.title).toBe("(1) Pricing")
      arrive(socket, reply("m3", "Two", 2, { conversation_id: "c2" }))
      expect(document.title).toBe("(2) Pricing")
      elsewhere("read", minute(1))
      expect(document.title).toBe("(1) Pricing")
      show("visible")
      expect(document.title).toBe("Pricing")

      show("hidden")
      document.title = "Checkout"
      show("visible")
      expect(document.title).toBe("Checkout")
      show("hidden")
      expect(document.title).toBe("(1) Checkout")
      element.remove()
      await settled()
      expect(document.title).toBe("Checkout")
    })

    test("a reply already read in another tab does not count when it arrives late", async () => {
      document.title = "Pricing"
      serve([conversation("c1")])
      const [element, socket] = await tab()
      show("hidden")
      elsewhere("read", minute(2))
      arrive(socket, reply("m2", "One", 1))
      arrive(socket, reply("m3", "Two", 2))
      await settled()
      expect(element.unread).toBe(0)
      expect(document.title).toBe("Pricing")
      expect(bubble(element)).toBeNull()
      arrive(socket, reply("m4", "Three", 3))
      expect(element.unread).toBe(1)
      expect(document.title).toBe("(1) Pricing")
    })

    describe("sound", () => {
      let played = 0
      const real = globalThis.AudioContext
      class FakeAudio {
        state = "suspended"
        currentTime = 0
        destination = {}
        resume = async () => void (this.state = "running")
        suspend = async () => void (this.state = "suspended")
        close = async () => void (this.state = "closed")
        #node() {
          const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} }
          const node = {
            frequency: param,
            gain: param,
            onended: null as (() => void) | null,
            connect: (next: unknown) => next,
            start: () => played++,
            stop: () => queueMicrotask(() => node.onended?.()),
          }
          return node
        }
        createOscillator = () => this.#node()
        createGain = () => this.#node()
      }
      const rung = () => settled(600)
      const press = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }))

      beforeEach(() => {
        played = 0
        globalThis.AudioContext = FakeAudio as unknown as typeof AudioContext
      })
      afterEach(() => {
        globalThis.AudioContext = real
      })

      test("plays once per message across tabs, and only after a key or pointer event", async () => {
        serve([conversation("c1")], withChat({ reply_sound: true }))
        const [, first] = await tab()
        const [, second] = await tab()
        const both = (data: ClientMessage) => [first, second].forEach((socket) => arrive(socket, data))
        both(reply("m2", "One", 1))
        await rung()
        expect(played).toBe(0)
        press()
        both(reply("m3", "Two", 2))
        await rung()
        expect(played).toBe(1)
        both(reply("m4", "Three", 3))
        await rung()
        expect(played).toBe(2)
      })

      test("stays silent while a tab shows the open chat, and plays when that page is hidden", async () => {
        serve([conversation("c1")], withChat({ reply_sound: true }))
        const [open, first] = await tab()
        await open.open()
        ;(shadow(open).activeElement as HTMLElement).blur()
        const [, second] = await tab()
        press()
        for (const socket of [first, second]) arrive(socket, reply("m2", "One", 1))
        await rung()
        expect(played).toBe(0)
        show("hidden")
        arrive(first, reply("m3", "Two", 2))
        await rung()
        expect(played).toBe(1)
      })

      test("stays silent for a reply already read in another tab", async () => {
        serve([conversation("c1")], withChat({ reply_sound: true }))
        const [, socket] = await tab()
        press()
        elsewhere("read", minute(1))
        arrive(socket, reply("m2", "One", 1))
        await rung()
        expect(played).toBe(0)
        arrive(socket, reply("m3", "Two", 2))
        await rung()
        expect(played).toBe(1)
      })

      test("the Home header mutes it, and that is remembered", async () => {
        serve([conversation("c1")], withChat({ reply_sound: true }))
        const mute = (element: YuvaChatElement) =>
          panel(element).querySelector<HTMLButtonElement>('.header button[aria-label="Mute reply sound"]')
        let [element, socket] = await tab()
        await element.open()
        await until(() => mute(element) !== null)
        expect(mute(element)!.getAttribute("aria-pressed")).toBe("false")
        mute(element)!.click()
        expect(mute(element)!.getAttribute("aria-pressed")).toBe("true")
        element.remove()
        sessionStorage.clear()
        ;[element, socket] = await tab()
        press()
        arrive(socket, reply("m2", "One", 1))
        await rung()
        expect(played).toBe(0)
        await element.open()
        await until(() => mute(element) !== null)
        expect(mute(element)!.getAttribute("aria-pressed")).toBe("true")
        await element.signOut()
        expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ muted: true })
        element.remove()

        serve([conversation("c1")])
        ;[element] = await tab()
        await element.open()
        await until(() => panel(element).querySelector(".home") !== null)
        expect(mute(element)).toBeNull()
      })
    })
  })

  describe("proactive messages", () => {
    type Offer = NonNullable<ClientInbox["chat"]["proactive_messages"]>[number]
    const page = globalThis as unknown as { happyDOM: { setURL(url: string): void } }
    const start = Date.parse("2026-10-13T12:00:00Z")
    const offer = (id: string, more: Partial<Offer> = {}): Offer => ({
      id,
      revision: 1,
      url_patterns: ["/pricing"],
      delay_seconds: 0,
      text: `Text of ${id}`,
      ...more,
    })
    const stored = { visitor_id: "v1", session: { token: "t1", expires_at: session.expires_at, sub: null } }
    const conversation = (status: ClientConversation["status"], unread = false): ClientConversation => ({
      id: "c0",
      kind: "conversation",
      subject: "Earlier",
      status,
      unread,
      can_rate: false,
      created_at: at,
      last_message: { id: "m0", author_type: "member", text: "Earlier", created_at: at },
      last_message_at: at,
    })
    let url = ""
    let clock = start
    let requests: string[] = []
    let sent: Record<string, unknown>[] = []
    let settings: (locale: string | null) => ClientInbox | null = () => null
    let saving: Promise<void> | undefined
    let conversations: ClientConversation[] = []
    let answered: ClientMessage[] = []
    let answering: Promise<void> | undefined

    const withOffers = (offers: Offer[], chat: Partial<ClientInbox["chat"]> = {}): ClientInbox => ({
      ...inbox,
      chat: { ...inbox.chat, proactive_messages: offers, ...chat },
    })
    const created: ClientConversationCreated = {
      conversation: { ...conversation("open"), id: "c1", last_message: undefined, last_message_at: undefined },
      message: message("m1", "Yes please", "contact"),
    }

    beforeEach(() => {
      url = location.href
      clock = start
      setSystemTime(new Date(clock))
      page.happyDOM.setURL("https://shop.example.com/pricing?plan=team#faq")
      requests = []
      sent = []
      conversations = []
      answered = []
      answering = undefined
      saving = undefined
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
        requests.push(route)
        const reply = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
        const current = settings(new Headers(init?.headers).get("Accept-Language"))
        if (route === "PUT /client/v1/contact") {
          await saving
          return reply(200, { id: "k1", name: "Ada", identified: false })
        }
        if (route === "GET /client/v1/channels/pk_test")
          return current ? reply(200, current) : reply(503, { error: { code: "unavailable", message: "" } })
        if (route.endsWith("/session")) return reply(200, { ...session, inbox: current })
        if (route === "GET /client/v1/conversations") return reply(200, { items: conversations })
        if (route === "POST /client/v1/conversations") {
          const body = JSON.parse(String(init?.body)) as Record<string, unknown>
          sent.push(body)
          return reply(201, { ...created, message: { ...created.message, client_id: String(body.client_id) } })
        }
        if (route.endsWith("/messages")) {
          await answering
          return reply(200, { items: answered })
        }
        if (route.endsWith("/lists")) return reply(200, { lists: [] })
        return reply(204, {})
      }) as typeof fetch
    })

    afterEach(() => {
      document.body.replaceChildren()
      Reflect.deleteProperty(document, "visibilityState")
      page.happyDOM.setURL(url)
      setSystemTime()
    })

    const settled = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms))
    const pass = async (seconds: number) => {
      clock += seconds * 1000
      setSystemTime(new Date(clock))
      window.dispatchEvent(new Event("popstate"))
      await settled()
    }
    const goTo = async (path: string) => {
      page.happyDOM.setURL(`https://shop.example.com${path}`)
      await pass(0)
    }
    const show = async (state: "visible" | "hidden") => {
      Object.defineProperty(document, "visibilityState", { value: state, configurable: true })
      document.dispatchEvent(new Event("visibilitychange"))
      await settled()
    }
    async function visit(attributes: Record<string, string> = {}): Promise<YuvaChatElement> {
      const element = mount({ channel: "pk_test", server: "http://yuva.test", locale: "en", ...attributes })
      for (let i = 0; i < 300 && !requests.some((route) => /channels\/pk_test$|conversations$/.test(route)); i++)
        await settled(10)
      await settled(80)
      return element
    }
    const bubble = (element: YuvaChatElement) => shadow(element).querySelector<HTMLElement>(".reply:not([hidden])")
    const text = (element: YuvaChatElement) => bubble(element)?.querySelector(".reply-text")?.textContent
    const click = (element: YuvaChatElement, part: "open" | "dismiss") =>
      bubble(element)!.querySelector<HTMLButtonElement>(`.reply-${part}`)!.click()
    const said = (element: YuvaChatElement) =>
      [...panel(element).querySelectorAll(".bubble:not(.greeting)")].map((node) => node.textContent)

    test("a pattern covers the whole path and * any characters", () => {
      expect(matchesPath("/pricing", "/pricing")).toBe(true)
      expect(matchesPath("/pricing", "/pricing/pro")).toBe(false)
      expect(matchesPath("/billing/*", "/billing/a/b")).toBe(true)
      expect(matchesPath("/billing/*", "/billing")).toBe(false)
      expect(matchesPath("/*/plans/*.html", "/en/plans/x.html")).toBe(true)
      expect(matchesPath("/ab*ba", "/aba")).toBe(false)
      expect(matchesPath("/a.c", "/abc")).toBe(false)
    })

    test("shows the first due message after visible time on a matching path, without a session", async () => {
      settings = () => withOffers([offer("p1", { delay_seconds: 20 }), offer("p2", { delay_seconds: 30 })])
      const element = await visit()
      const outside = document.createElement("input")
      document.body.append(outside)
      outside.focus()
      await pass(15)
      await show("hidden")
      await pass(60)
      await show("visible")
      expect(bubble(element)).toBeNull()
      await goTo("/about")
      await goTo("/pricing")
      await pass(15)
      expect(bubble(element)).toBeNull()
      await pass(5)
      expect(text(element)).toBe("Text of p1")
      expect(bubble(element)!.querySelector(".reply-name")?.textContent).toBe("Support")
      expect(bubble(element)!.getAttribute("aria-label")).toBe("New message")
      expect(shadow(element).querySelector('.sr[aria-live="polite"]')?.textContent).toBe("Support: Text of p1")
      expect(document.activeElement).toBe(outside)
      await pass(60)
      expect(shadow(element).querySelectorAll(".reply")).toHaveLength(1)
      expect(text(element)).toBe("Text of p1")
      await goTo("/about")
      expect(bubble(element)).toBeNull()
      expect(requests).toEqual(["GET /client/v1/channels/pk_test"])
      expect(loads).toBe(0)
      expect(document.cookie).toBe("")
    })

    test("notices a path that changed without an event", async () => {
      settings = () => withOffers([offer("p1", { url_patterns: ["/docs/*"] })])
      const element = await visit()
      expect(bubble(element)).toBeNull()
      page.happyDOM.setURL("https://shop.example.com/docs/start")
      await settled(1200)
      expect(text(element)).toBe("Text of p1")
    })

    test("a dismissal is remembered with the revision and silences the tab", async () => {
      let offers = [offer("p1", { revision: 2 }), offer("p2")]
      settings = () => withOffers(offers)
      let element = await visit()
      click(element, "dismiss")
      await pass(60)
      expect(bubble(element)).toBeNull()
      expect(JSON.parse(localStorage.getItem("yuva:pk_test:proactive")!)).toEqual({ p1: 2 })
      element.remove()
      requests = []
      element = await visit()
      expect(bubble(element)).toBeNull()
      element.remove()

      sessionStorage.clear()
      requests = []
      element = await visit()
      expect(text(element)).toBe("Text of p2")
      element.remove()

      offers = [offer("p1", { revision: 3 }), offer("p2")]
      requests = []
      element = await visit()
      expect(text(element)).toBe("Text of p1")
    })

    test("opening shows the text as the team's, sends nothing, and the answer names it", async () => {
      settings = () => withOffers([offer("p1", { text: "Questions about a plan?" })])
      const element = await visit()
      click(element, "open")
      await until(() => said(element).length > 0)
      expect(element.isOpen).toBe(true)
      expect(bubble(element)).toBeNull()
      expect(said(element)).toEqual(["Questions about a plan?"])
      expect(panel(element).querySelector(".theirs .author")?.textContent).toBe("Support")
      expect(localStorage.getItem("yuva:pk_test:proactive")).toBe('{"p1":1}')
      expect(requests.filter((route) => !route.startsWith("GET"))).toEqual([])
      expect(requests.some((route) => /session|conversations/.test(route))).toBe(false)

      const opener = {
        ...message("s1", "Questions about a plan?", "member"),
        conversation_id: "c1",
        author: { type: "system" as const },
        created_at: "2026-10-13T10:00:00.000122Z",
      }
      created.conversation.created_at = "2026-10-13T10:00:00.000123Z"
      created.message.created_at = "2026-10-13T10:00:00.000123Z"
      answered = [created.message, opener]
      const textarea = panel(element).querySelector("textarea")!
      textarea.value = "Yes please"
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
      await until(() => requests.includes("GET /client/v1/conversations/c1/messages"))
      await settled()
      expect(sent).toHaveLength(1)
      expect(sent[0]).toMatchObject({ body: "Yes please", proactive_message_id: "p1" })
      expect(said(element)).toEqual(["Questions about a plan?", "Yes please"])

      element.close()
      sockets.at(-1)!.receive({
        id: 1,
        type: "message.created",
        conversation_id: "c1",
        created_at: opener.created_at,
        data: opener,
      })
      expect(element.unread).toBe(0)
      expect(said(element)).toEqual(["Questions about a plan?", "Yes please"])
    })

    test("an answer redacted while its history loads stays redacted", async () => {
      settings = () => withOffers([offer("p1", { text: "Questions about a plan?" })])
      const element = await visit()
      click(element, "open")
      await until(() => said(element).length > 0)
      answered = [message("m1", "Yes please", "contact")]
      let answer = () => {}
      answering = new Promise((resolve) => (answer = resolve))
      const textarea = panel(element).querySelector("textarea")!
      textarea.value = "Yes please"
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
      await until(() => requests.includes("GET /client/v1/conversations/c1/messages") && sockets.length > 0)
      sockets.at(-1)!.receive({
        id: 1,
        type: "message.redacted",
        conversation_id: "c1",
        created_at: at,
        data: { ...message("m1", "", "contact"), redacted: true },
      })
      answer()
      await settled()
      expect(said(element)).not.toContain("Yes please")
      expect(panel(element).textContent).toContain("This message was removed")
    })

    test("a page load keeps the message being answered, and Home drops it", async () => {
      settings = () => withOffers([offer("p1")])
      let element = await visit()
      click(element, "open")
      await until(() => said(element).length > 0)
      element.remove()
      element = await visit()
      await until(() => said(element).length > 0)
      expect(said(element)).toEqual(["Text of p1"])
      panel(element).querySelector<HTMLButtonElement>('button[aria-label="Back"]')!.click()
      await compose(element)
      expect(said(element)).toEqual([])
    })

    test("opening the chat by its launcher ends the message", async () => {
      settings = () => withOffers([offer("p1")])
      const element = await visit()
      expect(text(element)).toBe("Text of p1")
      launcher(element)!.click()
      await until(() => !panel(element).hidden)
      element.close()
      await pass(5)
      expect(bubble(element)).toBeNull()
    })

    test("needs a visible launcher and a visitor who may chat", async () => {
      settings = () => withOffers([offer("p1")])
      let element = await visit({ launcher: "hidden" })
      expect(bubble(element)).toBeNull()
      element.removeAttribute("launcher")
      await settled()
      expect(text(element)).toBe("Text of p1")
      element.remove()

      settings = () => withOffers([offer("p1")], { allow_anonymous: false })
      requests = []
      element = await visit()
      expect(bubble(element)).toBeNull()
      element.setIdentityToken(() => "token")
      await pass(1)
      expect(text(element)).toBe("Text of p1")
    })

    test("waits while the contact has an unclosed conversation or an unread preview", async () => {
      settings = () => withOffers([offer("p1")], { reply_preview: true })
      const returning = () => {
        localStorage.setItem("yuva:pk_test", JSON.stringify(stored))
        return visit()
      }
      conversations = [conversation("snoozed")]
      let element = await returning()
      await pass(5)
      expect(bubble(element)).toBeNull()
      element.remove()

      conversations = [conversation("closed")]
      requests = []
      element = await returning()
      await pass(5)
      expect(text(element)).toBe("Text of p1")
      sockets.at(-1)!.receive({
        id: 1,
        type: "message.created",
        conversation_id: "c0",
        created_at: at,
        data: {
          ...message("m9", "One more thing", "member"),
          conversation_id: "c0",
          created_at: "2026-10-13T11:00:00Z",
        },
      })
      await settled()
      expect(shadow(element).querySelectorAll(".reply:not([hidden])")).toHaveLength(1)
      expect(text(element)).toBe("One more thing")
      click(element, "dismiss")
      await pass(1)
      expect(text(element)).toBe("Text of p1")
    })

    test("waits for a conversation another tab started after this page loaded", async () => {
      settings = () => withOffers([offer("p1", { delay_seconds: 20 })])
      let element = await visit()
      expect(loads).toBe(0)
      localStorage.setItem("yuva:pk_test", JSON.stringify(stored))
      conversations = [conversation("open")]
      await pass(20)
      await pass(5)
      expect(loads).toBe(1)
      expect(bubble(element)).toBeNull()
      element.remove()

      localStorage.removeItem("yuva:pk_test")
      requests = []
      element = await visit()
      localStorage.setItem("yuva:pk_test", JSON.stringify(stored))
      conversations = [conversation("closed")]
      await pass(20)
      await pass(5)
      expect(text(element)).toBe("Text of p1")
    })

    test("a sign-out takes back a message only signed-in visitors may answer", async () => {
      settings = () => withOffers([offer("p1")], { allow_anonymous: false })
      const element = await visit()
      element.setIdentityToken(() => "token")
      await pass(1)
      expect(text(element)).toBe("Text of p1")
      await element.signOut()
      expect(bubble(element)).toBeNull()
      await pass(120)
      expect(bubble(element)).toBeNull()
      expect(localStorage.getItem("yuva:pk_test:proactive")).toBeNull()
    })

    test("shows the text in the language chosen after the settings were read", async () => {
      settings = (locale) => withOffers([offer("p1", { text: `Text in ${locale}` })])
      let element = await visit({ launcher: "hidden" })
      element.setAttribute("locale", "tr")
      element.removeAttribute("launcher")
      await settled(80)
      expect(text(element)).toBe("Text in tr")
      element.remove()

      settings = (locale) => {
        document.querySelector("yuva-chat")!.setAttribute("locale", "tr")
        return withOffers([offer("p1", { text: `Text in ${locale}` })])
      }
      requests = []
      element = await visit()
      expect(text(element)).toBe("Text in tr")
      expect(requests).toHaveLength(2)
    })

    test("the answer names the message when the visitor goes Home while the details are saved", async () => {
      const pre_chat = { name: "required", email: "off", timing: "before_first_message" } as const
      settings = () => withOffers([offer("p1")], { pre_chat })
      let saved = () => {}
      saving = new Promise((resolve) => (saved = resolve))
      const element = await visit()
      click(element, "open")
      await until(() => said(element).length > 0)
      const name = panel(element).querySelector<HTMLInputElement>(".details:not([hidden]) label:not([hidden]) input")!
      name.value = "Ada"
      name.dispatchEvent(new Event("input", { bubbles: true }))
      const textarea = panel(element).querySelector("textarea")!
      textarea.value = "Yes please"
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
      await until(() => requests.includes("PUT /client/v1/contact"))
      panel(element).querySelector<HTMLButtonElement>('button[aria-label="Back"]')!.click()
      saved()
      await until(() => sent.length > 0)
      expect(sent).toHaveLength(1)
      expect(sent[0]).toMatchObject({ body: "Yes please", proactive_message_id: "p1" })
    })

    test("the loader and the panel work with the other's release before proactive messages", async () => {
      settings = () => withOffers([offer("p1")])
      const { loadPanel } = YuvaChatElement
      try {
        YuvaChatElement.loadPanel = async () => {
          const { mount } = await loadPanel()
          return { mount: (host) => mount({ ...host, setSettings: undefined }) }
        }
        let element = await visit()
        launcher(element)!.click()
        await compose(element)
        expect(panel(element).querySelector("textarea")).not.toBeNull()
        element.remove()
        sessionStorage.clear()
        localStorage.removeItem("yuva:pk_test:proactive")

        YuvaChatElement.loadPanel = async () => {
          const { mount } = await loadPanel()
          return { mount: (host) => Object.assign(mount(host), { quiet: undefined, answer: undefined }) }
        }
        requests = []
        element = await visit()
        click(element, "open")
        await until(() => !panel(element).hidden)
        await compose(element)
        element.close()
        await pass(5)
        expect(bubble(element)).toBeNull()
      } finally {
        YuvaChatElement.loadPanel = loadPanel
      }
    })

    test("fetches settings older than five minutes before showing", async () => {
      let current: ClientInbox | null = withOffers([offer("p1", { delay_seconds: 400 })])
      settings = () => current
      const element = await visit()
      current = null
      await pass(400)
      expect(requests).toHaveLength(2)
      expect(bubble(element)).toBeNull()
      await pass(5)
      expect(requests).toHaveLength(2)
      current = withOffers([offer("p1", { delay_seconds: 400, revision: 2, text: "Now cheaper" })])
      await pass(60)
      expect(requests).toHaveLength(3)
      expect(text(element)).toBe("Now cheaper")
    })
  })

  describe("suggested articles", () => {
    const withHelp: ClientInbox = {
      ...inbox,
      help: { url: "https://help.example.com", locales: ["en"], default_locale: "en" },
    }
    const found = ["Refunds", "Returns", "Invoices"].map((title, i) => ({
      id: `a${i + 1}`,
      number: i + 1,
      locale: "en",
      title,
      excerpt: "",
      url: `https://help.example.com/${i + 1}`,
      highlights: [],
    }))
    const opened: ClientHelpArticle = {
      id: "a2",
      number: 2,
      locale: "en",
      fallback: false,
      title: "Returns",
      body_html: "<p>Within 14 days.</p>",
      updated_at: at,
      url: "https://help.example.com/2",
      related: [],
    }
    const thread: ClientConversation = {
      id: "c1",
      kind: "conversation",
      subject: "Hello",
      status: "open",
      unread: false,
      can_rate: false,
      created_at: at,
    }
    const question = "How do I return my order?"

    function serve(current: ClientInbox = withHelp, answer: () => [number, unknown] = () => [200, { items: found }]) {
      const requests: string[] = []
      const searches: URLSearchParams[] = []
      const sent: Record<string, unknown>[] = []
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input))
        const route = `${init?.method ?? "GET"} ${url.pathname}`
        requests.push(route)
        const reply = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
        const help = "GET /client/v1/channels/pk_test/help"
        if (route === "GET /client/v1/channels/pk_test") return reply(200, current)
        if (route === `${help}/search`) {
          searches.push(url.searchParams)
          return reply(...answer())
        }
        if (route === `${help}/articles/a2`) return reply(200, opened)
        if (route === "POST /client/v1/session") return reply(201, { ...session, inbox: current })
        if (route === "GET /client/v1/conversations") return reply(200, { items: [] })
        if (route === "POST /client/v1/conversations") {
          const body = JSON.parse(String(init?.body)) as Record<string, unknown>
          sent.push(body)
          return reply(201, {
            conversation: thread,
            message: message("m1", String(body.body), "contact", String(body.client_id)),
          })
        }
        return reply(204, {})
      }) as typeof fetch
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
      return { requests, searches, sent }
    }

    const chat = async () => {
      const element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale: "en" })
      await compose(element)
      return element
    }
    const field = (element: YuvaChatElement) => panel(element).querySelector<HTMLTextAreaElement>("textarea")
    const type = (element: YuvaChatElement, text: string) => {
      field(element)!.value = text
      field(element)!.dispatchEvent(new Event("input", { bubbles: true }))
    }
    const send = (element: YuvaChatElement) =>
      field(element)!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
    const rows = (element: YuvaChatElement) => [...panel(element).querySelectorAll<HTMLElement>(".suggest-row")]
    const titles = (element: YuvaChatElement) => rows(element).map((row) => row.textContent)
    const click = (element: YuvaChatElement, label: string) =>
      [...panel(element).querySelectorAll<HTMLElement>("button")]
        .find((node) => (node.getAttribute("aria-label") ?? node.textContent) === label)!
        .click()
    const pause = () => new Promise((resolve) => setTimeout(resolve, 680))

    test("searches once after a pause, without a session, and shows up to three titles", async () => {
      const { requests, searches } = serve()
      const element = await chat()
      type(element, " elevenchars ")
      await pause()
      expect(searches).toHaveLength(0)

      type(element, "How do I ret")
      await new Promise((resolve) => setTimeout(resolve, 300))
      type(element, question)
      await new Promise((resolve) => setTimeout(resolve, 400))
      expect(searches).toHaveLength(0)
      await until(() => rows(element).length > 0)
      expect(searches.map((params) => Object.fromEntries(params))).toEqual([{ q: question, locale: "en", limit: "3" }])
      expect(titles(element)).toEqual(["Refunds", "Returns", "Invoices"])
      expect(panel(element).querySelector(".suggest")?.getAttribute("aria-label")).toBe("These might help")
      expect(requests).not.toContain("POST /client/v1/session")

      type(element, "short")
      expect(rows(element)).toHaveLength(0)

      type(element, "😀".repeat(250))
      await pause()
      expect(searches.at(-1)?.get("q")).toBe("😀".repeat(200))
    })

    test("opens an article, returns to the text and sends the article's id", async () => {
      const { sent } = serve()
      const element = await chat()
      for (const back of [".header .icon", ".hback .link"]) {
        type(element, question)
        await pause()
        rows(element)[1]!.click()
        await until(() => panel(element).querySelector(".article-title") !== null)
        expect(panel(element).querySelector(".article-title")?.textContent).toBe("Returns")
        panel(element).querySelector<HTMLElement>(back)!.click()
        expect(field(element)?.value).toBe(question)
        expect(titles(element)).toEqual(["Refunds", "Returns", "Invoices"])
      }

      send(element)
      await until(() => sent.length > 0)
      expect(sent[0]).toMatchObject({ body: question, help_article_id: "a2" })
      expect(rows(element)).toHaveLength(0)
    })

    test("a dismissal holds across a page load until the conversation starts", async () => {
      const { searches, sent } = serve()
      let element = await chat()
      type(element, question)
      await pause()
      click(element, "Dismiss")
      expect(rows(element)).toHaveLength(0)

      element.remove()
      element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale: "en" })
      await until(() => field(element) !== null)
      type(element, `${question} Today`)
      await pause()
      expect(searches).toHaveLength(1)

      send(element)
      await until(() => sent.length > 0)
      expect(sent[0]).not.toHaveProperty("help_article_id")
      await until(() => panel(element).querySelector(".meta")?.textContent?.startsWith("Sent") ?? false)
      type(element, "One more thing about it")
      await pause()
      expect(searches).toHaveLength(1)

      click(element, "Back")
      click(element, "Start a new conversation")
      type(element, "A different question")
      await pause()
      expect(titles(element)).toEqual(["Refunds", "Returns", "Invoices"])
    })

    test("shows nothing without results or on an error, and works again after it", async () => {
      const problem = (code: string) => ({ error: { code, message: code } })
      let answer: [number, unknown] = [200, { items: found }]
      serve(withHelp, () => answer)
      const element = await chat()
      const failures: [number, unknown][] = [
        [200, { items: [] }],
        [429, problem("rate_limited")],
        [404, problem("help_off")],
        [500, problem("internal")],
      ]
      for (const [i, failure] of failures.entries()) {
        answer = [200, { items: found }]
        type(element, `${question} ${i}`)
        await pause()
        expect(rows(element)).toHaveLength(3)
        answer = failure
        type(element, `${question} ${i} again`)
        await pause()
        expect(rows(element)).toHaveLength(0)
        expect(field(element)).not.toBeNull()
      }
    }, 10_000)

    test("does not search without a help center", async () => {
      const { searches } = serve(inbox)
      const element = await chat()
      type(element, question)
      await pause()
      expect(searches).toHaveLength(0)
    })
  })

  describe("attachment limits", () => {
    async function composer(limited: ClientInbox): Promise<YuvaChatElement> {
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
        const reply = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
        if (route === "GET /client/v1/channels/pk_test") return reply(200, limited)
        if (route === "POST /client/v1/session") return reply(201, { ...session, inbox: limited })
        if (route === "GET /client/v1/conversations") return reply(200, { items: [] })
        return reply(204, {})
      }) as typeof fetch
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
      const element = mount({ layout: "embedded", channel: "pk_test", server: "http://yuva.test", locale: "en" })
      await compose(element)
      return element
    }

    const picker = (element: YuvaChatElement) => panel(element).querySelector<HTMLInputElement>('input[type="file"]')!
    const attachButton = (element: YuvaChatElement) =>
      panel(element).querySelector<HTMLButtonElement>('.tools button[aria-label="Attach files"]')!
    const pick = (element: YuvaChatElement, files: File[]) => {
      Object.defineProperty(picker(element), "files", { value: files, configurable: true })
      picker(element).dispatchEvent(new Event("change"))
    }

    test("sets accept and refuses a file that is too big before uploading it", async () => {
      const element = await composer(inbox)
      expect(picker(element).accept).toBe("image/*,application/pdf")
      expect(attachButton(element).hidden).toBe(false)

      pick(element, [new File([new Uint8Array(3 * 1024 * 1024)], "huge.png", { type: "image/png" })])
      const note = panel(element).querySelector<HTMLElement>(".error")!
      expect(note.hidden).toBe(false)
      expect(note.textContent).toBe("huge.png is too large. The limit is 2 MB.")
      expect(panel(element).querySelectorAll(".chip")).toHaveLength(0)

      pick(element, [new File(["x"], "ok.png", { type: "image/png" })])
      expect(note.hidden).toBe(true)
      expect(panel(element).querySelectorAll(".chip")).toHaveLength(1)
    })

    test("refuses a type the channel does not accept", async () => {
      const element = await composer(inbox)
      pick(element, [new File(["x"], "run.exe", { type: "application/x-msdownload" })])
      expect(panel(element).querySelector(".error")?.textContent).toBe("run.exe is not an accepted file type.")
      expect(panel(element).querySelectorAll(".chip")).toHaveLength(0)
    })

    test("hides the attach button when no type is allowed", async () => {
      const element = await composer({ ...inbox, attachments: { max_bytes: 1024, types: [] } })
      expect(attachButton(element).hidden).toBe(true)
    })

    const image = (name: string) => new File(["x"], name, { type: "image/png" })
    const drag = (
      element: YuvaChatElement,
      type: string,
      { files = [], types = ["Files"], to = null }: { files?: File[]; types?: string[]; to?: Element | null } = {}
    ) => {
      const event = new Event(type, { bubbles: true, cancelable: true, composed: true })
      const dataTransfer = { files, types, dropEffect: "" }
      Object.assign(event, { dataTransfer, relatedTarget: to })
      const target = panel(element).querySelector(".body")!.firstElementChild!
      target.dispatchEvent(event)
      return { prevented: event.defaultPrevented, effect: dataTransfer.dropEffect }
    }
    const overlay = (element: YuvaChatElement) => panel(element).querySelector<HTMLElement>(".drop")!
    const chips = (element: YuvaChatElement) =>
      [...panel(element).querySelectorAll(".chip b")].map((name) => name.textContent)

    test("shows where to drop files and attaches them like the picker", async () => {
      const element = await composer(inbox)
      expect(overlay(element).hidden).toBe(true)
      expect(drag(element, "dragenter")).toEqual({ prevented: true, effect: "copy" })
      expect(drag(element, "dragover")).toEqual({ prevented: true, effect: "copy" })
      expect(overlay(element).hidden).toBe(false)
      expect(overlay(element).textContent).toBe("Drop files to attach")

      drag(element, "dragleave", { to: panel(element).querySelector("textarea") })
      expect(overlay(element).hidden).toBe(false)
      drag(element, "dragleave")
      expect(overlay(element).hidden).toBe(true)

      drag(element, "dragover")
      const files = [image("ok.png"), new File(["x"], "run.exe", { type: "application/x-msdownload" })]
      expect(drag(element, "drop", { files }).prevented).toBe(true)
      expect(overlay(element).hidden).toBe(true)
      expect(chips(element)).toEqual(["ok.png"])
      expect(panel(element).querySelector(".error")?.textContent).toBe("run.exe is not an accepted file type.")

      drag(element, "drop", { files: [new File([new Uint8Array(3 * 1024 * 1024)], "huge.png", { type: "image/png" })] })
      expect(chips(element)).toEqual(["ok.png"])
      expect(panel(element).querySelector(".error")?.textContent).toBe("huge.png is too large. The limit is 2 MB.")
    })

    test("keeps ten files and says so", async () => {
      const element = await composer(inbox)
      const note = panel(element).querySelector<HTMLElement>(".error")!
      const names = Array.from({ length: 12 }, (_, index) => `${index + 1}.png`)
      drag(element, "drop", { files: names.slice(0, 10).map(image) })
      expect(chips(element)).toHaveLength(10)
      expect(note.hidden).toBe(true)
      drag(element, "drop", { files: names.slice(10).map(image) })
      expect(chips(element)).toEqual(names.slice(0, 10))
      expect(note.hidden).toBe(false)
      expect(note.textContent).toBe("You can attach up to 10 files.")
    })

    test("adds nothing and does not let the browser open the file when no type is allowed", async () => {
      const element = await composer({ ...inbox, attachments: { max_bytes: 1024, types: [] } })
      expect(drag(element, "dragover")).toEqual({ prevented: true, effect: "none" })
      expect(overlay(element).hidden).toBe(true)
      expect(drag(element, "drop", { files: [image("ok.png")] }).prevented).toBe(true)
      expect(chips(element)).toEqual([])
      expect(panel(element).querySelector<HTMLElement>(".error")!.hidden).toBe(true)
    })

    test("takes no files outside a thread and leaves dragged text to the browser", async () => {
      const element = await composer(inbox)
      expect(drag(element, "dragover", { types: ["text/plain"] })).toEqual({ prevented: false, effect: "" })
      expect(drag(element, "drop", { types: ["text/plain"] }).prevented).toBe(false)
      expect(overlay(element).hidden).toBe(true)

      panel(element).querySelector<HTMLButtonElement>('button[aria-label="Back"]')!.click()
      await until(() => panel(element).querySelector(".home .primary") !== null)
      expect(drag(element, "dragover")).toEqual({ prevented: true, effect: "none" })
      expect(overlay(element).hidden).toBe(true)
      expect(drag(element, "drop", { files: [image("ok.png")] }).prevented).toBe(true)
      expect(chips(element)).toEqual([])
    })
  })
})
