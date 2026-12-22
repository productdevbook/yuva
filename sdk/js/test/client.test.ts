import { describe, expect, test } from "bun:test"
import { createYuvaClient, type YuvaClientOptions } from "../src/index"

interface Run {
  dom: boolean
  visitor: string
  stored: { visitor_id?: string; session?: { token: string } }
  first: { body: string; client_id: string }
  contact: { name: string; typed_email: string }
  sessions: number
  token: string
  requests: { method: string; path: string; headers: Record<string, string>; body: string }[]
}

test("createYuvaClient opens a session and sends messages without a DOM", () => {
  const run = Bun.spawnSync([process.execPath, `${import.meta.dir}/headless.ts`], {
    env: { ...process.env, NODE_ENV: "test" },
  })
  expect(run.stderr.toString()).toBe("")
  const result = JSON.parse(run.stdout.toString()) as Run
  expect(result.dom).toBe(false)

  const [start, send] = result.requests
  expect(start?.path).toBe("/client/v1/session")
  const body = JSON.parse(start?.body ?? "{}")
  expect(body.channel_key).toBe("pk_test")
  expect(body.client_info).toMatchObject({ sdk_name: "yuva-js", platform: "web" })
  expect(result.visitor).toBe("v1")
  expect(result.stored.visitor_id).toBe("v1")

  expect(send?.path).toBe("/client/v1/conversations/c9/messages")
  expect(send?.headers.authorization).toBe("Bearer t1")
  expect(send?.headers["idempotency-key"]).toBe("client-1")
  expect(JSON.parse(send?.body ?? "{}")).toEqual({ body: "Hello", client_id: "client-1" })
  expect(result.first).toMatchObject({ body: "Hello", client_id: "client-1" })

  const renewed = result.requests.slice(2, 5).map((r) => `${r.method} ${r.path} ${r.headers.authorization ?? ""}`)
  expect(renewed).toEqual([
    "POST /client/v1/conversations/c9/messages Bearer t1",
    "POST /client/v1/session ",
    "POST /client/v1/conversations/c9/messages Bearer t2",
  ])
  expect(JSON.parse(result.requests[3]?.body ?? "{}")).toMatchObject({ channel_key: "pk_test", visitor_id: "v1" })
  expect(result.sessions).toBe(2)
  expect(result.token).toBe("t2")
  expect(result.stored.session?.token).toBe("t2")

  const uploads = result.requests.slice(5, 7)
  expect(uploads).toHaveLength(2)
  expect(uploads[0]?.headers["content-type"]).toStartWith("multipart/form-data; boundary=")
  expect(uploads[0]?.headers["idempotency-key"]).toBe("client-3")
  expect(uploads[0]?.body).toContain('filename="shot.png"')
  expect(uploads[1]?.body).toBe(uploads[0]?.body ?? "")
  expect(uploads[1]?.headers["content-type"]).toBe(uploads[0]?.headers["content-type"] ?? "")

  const [update, ...rest] = result.requests.slice(7)
  expect(rest).toHaveLength(0)
  expect(`${update?.method} ${update?.path} ${update?.headers.authorization}`).toBe("PUT /client/v1/contact Bearer t2")
  expect(JSON.parse(update?.body ?? "{}")).toEqual({ name: "Ada", email: "ada@example.com" })
  expect(result.contact).toMatchObject({ name: "Ada", typed_email: "ada@example.com" })
})

describe("language and page", () => {
  interface Sent {
    route: string
    language: string | null
    body: string
  }

  class FakeSocket {
    static all: FakeSocket[] = []
    readyState = 1
    onmessage: ((event: { data: string }) => void) | null = null
    constructor(readonly url: URL) {
      FakeSocket.all.push(this)
    }
    close(): void {
      this.readyState = 3
    }
  }

  function setup(options: Partial<YuvaClientOptions> = {}, answer?: (sent: Sent) => Promise<void>) {
    const requests: Sent[] = []
    FakeSocket.all = []
    const client = createYuvaClient({
      server: "https://yuva.example",
      channel: "pk_test",
      storage: { getItem: () => null, setItem: () => undefined },
      WebSocket: FakeSocket as unknown as typeof WebSocket,
      fetch: async (url, init) => {
        const sent = {
          route: `${init.method} ${new URL(url).pathname}`,
          language: new Headers(init.headers).get("accept-language"),
          body: init.body instanceof Blob ? await init.body.text() : String(init.body ?? "{}"),
        }
        requests.push(sent)
        await answer?.(sent)
        const inbox = { id: "i1", name: "Support", chat: { greeting: sent.language ?? "default" } }
        return Response.json({
          token: "t1",
          expires_at: "2099-01-01T00:00:00Z",
          contact: { id: "k1", name: "", identified: false },
          inbox,
          ...inbox,
        })
      },
      ...options,
    })
    return { client, requests }
  }

  async function onPage(url: string, title: string, run: () => Promise<void>): Promise<void> {
    const { happyDOM } = globalThis as unknown as { happyDOM: { setURL(url: string): void } }
    const previous = { url: location.href, title: document.title }
    happyDOM.setURL(url)
    document.title = title
    try {
      await run()
    } finally {
      happyDOM.setURL(previous.url)
      document.title = previous.title
    }
  }

  test("the locale goes with every request and the WebSocket", async () => {
    const { client, requests } = setup({ locale: "pt_BR" })
    await client.channelSettings()
    await client.connect()
    await client.sendMessage("c1", { body: "Hello" })
    expect(requests.map(({ route, language }) => `${route} ${language}`)).toEqual([
      "GET /client/v1/channels/pk_test pt-br",
      "POST /client/v1/session pt-br",
      "POST /client/v1/conversations/c1/messages pt-br",
    ])
    expect(FakeSocket.all[0]!.url.searchParams.get("locale")).toBe("pt-br")
    client.disconnect()
  })

  test("without a locale, or with one that is no language tag, nothing is sent", async () => {
    for (const locale of [undefined, null, "", "Türkçe", "en;q=0.5"]) {
      const { client, requests } = setup({ locale })
      await client.connect()
      expect(client.locale).toBeNull()
      expect(requests[0]?.language).toBeNull()
      expect(FakeSocket.all[0]!.url.searchParams.has("locale")).toBe(false)
      client.disconnect()
    }
  })

  test("setLocale reconnects with the new language and keeps the replay position", async () => {
    const { client, requests } = setup({ locale: "en" })
    client.setLocale("de")
    expect(FakeSocket.all).toHaveLength(0)
    await client.connect()
    FakeSocket.all[0]!.onmessage?.({ data: JSON.stringify({ type: "ready", last_event_id: 7 }) })
    client.setLocale("de")
    expect(FakeSocket.all).toHaveLength(1)
    client.setLocale("tr")
    expect(FakeSocket.all).toHaveLength(2)
    expect(FakeSocket.all[0]!.readyState).toBe(3)
    expect(FakeSocket.all[1]!.url.search).toBe("?locale=tr&last_event_id=7")
    await client.refresh()
    expect(requests.map(({ language }) => language)).toEqual(["de", "tr"])
    client.disconnect()
  })

  test("settings asked for in the previous language are asked for again", async () => {
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    const { client } = setup({ locale: "en" }, ({ language }) => (language === "en" ? held : Promise.resolve()))
    const settings = client.channelSettings()
    client.setLocale("tr")
    release()
    expect((await settings).chat.greeting).toBe("tr")
  })

  test("a message sends the page it is written on, without query and fragment", () =>
    onPage("https://shop.example.com/pricing?plan=pro#faq", "Pricing", async () => {
      const { client, requests } = setup()
      await client.sendMessage("c1", { body: "Hello", client_id: "m1" })
      await client.sendMessage("c1", { body: "File", files: [new File(["x"], "x.png")], client_id: "m2" })
      const [, json, form] = requests
      expect(JSON.parse(json!.body)).toEqual({
        body: "Hello",
        client_id: "m1",
        page_url: "https://shop.example.com/pricing",
        page_title: "Pricing",
      })
      expect(form!.body).toContain('name="page_url"\r\n\r\nhttps://shop.example.com/pricing\r\n')
      expect(form!.body).toContain('name="page_title"\r\n\r\nPricing\r\n')
    }))

  test("startConversation names the proactive message it answers", async () => {
    const { client, requests } = setup()
    await client.startConversation({ body: "Hello", client_id: "m1", page_url: null, proactive_message_id: "p1" })
    await client.startConversation({ files: [new File(["x"], "x.png")], client_id: "m2", proactive_message_id: "p1" })
    const [, json, form] = requests
    expect(JSON.parse(json!.body)).toEqual({ body: "Hello", client_id: "m1", proactive_message_id: "p1" })
    expect(form!.body).toContain('name="proactive_message_id"\r\n\r\np1\r\n')
  })

  test("messages carry the consent to the AI agent and the request for a person, also with files", async () => {
    const { client, requests } = setup()
    const files = [new File(["x"], "x.png")]
    await client.startConversation({ body: "Hello", client_id: "m1", page_url: null, ai_consent: true })
    await client.startConversation({ files, client_id: "m2", ai_consent: true, ask_person: true })
    await client.askPerson("c1", { client_id: "m3", page_url: null })
    await client.askPerson("c1", { body: "Bir kişiyle görüşmek istiyorum.", client_id: "m4", page_url: null })
    await client.sendMessage("c1", { files, client_id: "m5" })
    const [, consent, form, asked, translated, plain] = requests
    expect(JSON.parse(consent!.body)).toEqual({ body: "Hello", client_id: "m1", ai_consent: true })
    expect(form!.body).toContain('name="ask_person"\r\n\r\ntrue\r\n')
    expect(form!.body).toContain('name="ai_consent"\r\n\r\ntrue\r\n')
    expect(asked!.route).toBe("POST /client/v1/conversations/c1/messages")
    expect(JSON.parse(asked!.body)).toEqual({
      body: "I'd like to talk to a person.",
      client_id: "m3",
      ask_person: true,
    })
    expect(JSON.parse(translated!.body)).toMatchObject({ body: "Bir kişiyle görüşmek istiyorum.", ask_person: true })
    expect(plain!.body).not.toMatch(/ask_person|ai_consent/)
  })

  test("feedback about a help article carries help_article_id and the article's locale", async () => {
    const { client, requests } = setup()
    await client.sendFeedback({ body: "No dates", help_article_id: "a1", locale: "tr", allow_email: false })
    expect(requests.at(-1)!.route).toBe("POST /client/v1/feedback")
    expect(JSON.parse(requests.at(-1)!.body)).toMatchObject({
      body: "No dates",
      help_article_id: "a1",
      locale: "tr",
      allow_email: false,
    })
  })

  test("sendTranscript names an address only when it is given one", async () => {
    const { client, requests } = setup()
    await client.sendTranscript("c1")
    await client.sendTranscript("c1", " ada@example.com ")
    expect(requests.slice(1).map(({ route, body }) => [route, JSON.parse(body)])).toEqual([
      ["POST /client/v1/conversations/c1/transcript", {}],
      ["POST /client/v1/conversations/c1/transcript", { email: "ada@example.com" }],
    ])
  })

  test("page_url null and clientInfo false keep the page out of messages", () =>
    onPage("https://shop.example.com/pricing", "Pricing", async () => {
      const sent = async (options: Partial<YuvaClientOptions>, page: { page_url?: string | null } = {}) => {
        const { client, requests } = setup(options)
        await client.sendMessage("c1", { body: "Hello", client_id: "m1", ...page })
        return JSON.parse(requests[1]!.body) as Record<string, unknown>
      }
      const bare = { body: "Hello", client_id: "m1" }
      expect(await sent({}, { page_url: null })).toEqual(bare)
      expect(await sent({ clientInfo: false })).toEqual(bare)
      const own = { page_url: "https://shop.example.com/cart" }
      expect(await sent({}, own)).toEqual({ ...bare, ...own })
      expect(await sent({ clientInfo: false }, own)).toEqual({ ...bare, ...own })

      const { client, requests } = setup({ clientInfo: false })
      await client.startConversation({ body: "Hello" })
      expect(JSON.parse(requests[1]!.body)).toMatchObject({ page_url: "https://shop.example.com/pricing" })
    }))
})

test("a message refused after the visitor changed is not sent as the next visitor", async () => {
  const refused = Promise.withResolvers<void>()
  const sent: string[] = []
  let sessions = 0
  const answer = (status: number, body: object) => new Response(JSON.stringify(body), { status })
  const client = createYuvaClient({
    server: "http://yuva.test",
    channel: "pk_test",
    fetch: async (url, init) => {
      if (String(url).endsWith("/session")) {
        const expires_at = new Date(Date.now() + 3_600_000).toISOString()
        return answer(201, { token: `t${++sessions}`, expires_at, inbox: {}, contact: { id: `p${sessions}` } })
      }
      sent.push(new Headers(init?.headers).get("authorization") ?? "")
      await refused.promise
      return answer(401, { code: "unauthorized" })
    },
  })
  await client.start()
  const message = client.sendMessage("c1", { body: "From Ada", ask_person: true }).catch((error: unknown) => error)
  while (sent.length === 0) await new Promise((resolve) => setTimeout(resolve, 1))
  client.setIdentityToken(() => null)
  await client.start()
  refused.resolve()
  expect(await message).toMatchObject({ status: 401 })
  expect(sent).toEqual(["Bearer t1"])
})
