import { createHash } from "node:crypto"
import { gzipSync } from "node:zlib"
import { chromium, type Browser, type Request } from "playwright-core"

import budget from "./budget.json"
import { settled } from "./settled"

type Load = { gzip: Record<"html" | "js" | "css", number>; script: number; catalogs: number; files: number }

const dist = Bun.argv[2] ? `${Bun.argv[2]}/` : new URL("../dist/", import.meta.url).pathname

const now = Date.now()
const ago = (days: number) => new Date(now - days * 86_400_000).toISOString()
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const [person, workspace, member] = [id(1), id(2), id(3)]
const products = ["Kite", "Harbor"].map((name, i) => ({ id: id(10 + i), name, slug: name.toLowerCase() }))
const contacts = ["Ada Example", "Ben Example", "Cem Example"].map((name, i) => ({ id: id(20 + i), name }))
const waiting = contacts.map((contact, i) => ({
  id: id(30 + i),
  inbox_id: products[i % 2].id,
  subject: `Question ${i + 1}`,
  preview: "How do I change my plan?",
  contact,
  since: ago(i + 1),
}))
const totals = { conversations: 12, closed: 9, first_replies: 9, good: 4, bad: 1, sla_met: 8, sla_breached: 1 }
const routes = {
  "/": {
    heading: /^Overview/,
    parts: [`a[href="/inbox/${waiting[0].id}"]`, '[data-slot="chart"] svg', '[aria-label="Waiting by product"]'],
  },
  "/inbox": { heading: /^Inbox/, parts: waiting.map((c) => `[data-row-id="${c.id}"]`) },
}
const byInbox = (count: number) => products.map((p) => ({ id: p.id, count }))

const answers: Record<string, unknown> = {
  "/v1/version": { version: "0.0.0", signup: "closed" },
  "/v1/me": {
    person: { id: person, email: "ada@example.com", name: "Ada", locale: "en", availability: "auto" },
    memberships: [
      {
        workspace: {
          id: workspace,
          name: "Example",
          week_start: "monday",
          join_role: "agent",
          bots_may_send: false,
          broadcasts: {
            mode: "on",
            status: "allowed",
            sent_today: 0,
            by_keys: false,
            require_signoff: false,
          },
          created_at: ago(90),
        },
        member_id: member,
        role: "owner",
        only_owner: true,
        inbox_count: products.length,
        member_count: 1,
        unread: waiting.length,
      },
    ],
  },
  "/v1/members": {
    items: [
      {
        id: member,
        person_id: person,
        email: "ada@example.com",
        name: "Ada",
        title: "",
        role: "owner",
        availability: "auto",
        online: true,
        created_at: ago(90),
      },
    ],
  },
  "/v1/inboxes": {
    items: products.map((p) => ({
      ...p,
      description: "",
      languages: ["en"],
      purpose: "support",
      product_inbox_id: null,
      owner_member_id: null,
      branding: {},
      default_locale: "en",
      timezone: "UTC",
      mode: "async",
      business_hours: { enabled: false, intervals: [] },
      feedback_categories: [],
      assignment_mode: "off",
      ask_for_rating: true,
      sender: {},
      signature: {},
      created_at: ago(90),
      updated_at: ago(90),
    })),
  },
  "/v1/home": {
    period: { days: 14, timezone: "UTC", since: ago(14), until: ago(0), previous_since: ago(28) },
    inbox: {
      open: waiting.length,
      sla_breached: 0,
      unassigned: waiting.length,
      waiting: waiting.length,
      feedback: 0,
      waiting_conversations: waiting,
    },
    activity: {
      ...totals,
      closed_by_me: 9,
      previous: totals,
      days: Array.from({ length: 14 }, (_, i) => ({
        day: ago(13 - i).slice(0, 10),
        conversations: i % 3,
        closed: i % 2,
        closed_by_me: i % 2,
        first_replies: i % 2,
        good: 0,
        bad: 0,
        inboxes: [{ inbox_id: products[0].id, conversations: i % 3 }],
      })),
    },
    products: products.map((p) => ({ inbox_id: p.id, open: 2, open_sla_breached: 0, waiting: 1, ...totals })),
    team: { members: [{ member_id: member, open: waiting.length }] },
    status_pages: [],
    upcoming: [],
  },
  "/v1/reports": {
    from: ago(1).slice(0, 10),
    to: ago(0).slice(0, 10),
    timezone: "UTC",
    granularity: "day",
    metrics: ["opened", "closed", "replies", "first_reply"],
    group_by: "member",
    totals: { opened: 3, closed: 2, replies: 4, first_replies: 2 },
    series: [1, 0].map((days) => ({ start: ago(days).slice(0, 10), values: { opened: 2, closed: 1, replies: 2 } })),
    groups: [],
  },
  "/v1/reports/hours": {
    from: ago(1).slice(0, 10),
    to: ago(0).slice(0, 10),
    timezone: "UTC",
    opened: 3,
    cells: [],
  },
  "/v1/me/feed/counts": { unread: 0, snoozed: 0, done: 0, events: {}, inboxes: [] },
  "/v1/conversations/counts": {
    trash: 0,
    feedback: 0,
    feedback_categories: [],
    all: waiting.length,
    pending: 0,
    snoozed: 0,
    spam: 0,
    mine: 0,
    unassigned: waiting.length,
    inboxes: byInbox(2),
    assignees: [],
    labels: [],
    teams: [],
    mine_teams: 0,
    starred: 0,
    outbound: 0,
    outbound_inboxes: byInbox(0),
    automatic: 0,
    automatic_inboxes: byInbox(0),
    unassigned_inboxes: byInbox(2),
  },
  "/v1/conversations": {
    items: waiting.map(({ since, contact, ...conversation }) => ({
      ...conversation,
      inbox_purpose: "support",
      contact_id: contact.id,
      contact,
      kind: "conversation",
      status: "open",
      priority: "normal",
      spam: false,
      automatic: false,
      labels: [],
      fields: {},
      last_activity_at: since,
      created_at: since,
      updated_at: since,
      message_count: 1,
      has_attachments: false,
      unread: true,
    })),
  },
}

const index = await Bun.file(`${dist}index.html`).text()

// The policy api/internal/ui sends with the page: an inline script runs only when its hash is listed.
const inline = [...index.matchAll(/<script([^>]*)>(.*?)<\/script>/gis)]
  .filter(([, attributes]) => !/\ssrc\s*=|\stype\s*=\s*["']?application\/json/i.test(attributes))
  .map(([, , code]) => ` 'sha256-${createHash("sha256").update(code).digest("base64")}'`)
const policy = `default-src 'self'; script-src 'self'${inline.join("")}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'`

let served = new Set<string>()

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request, bun) {
    const { pathname } = new URL(request.url)
    if (pathname === "/v1/realtime") return bun.upgrade(request) ? undefined : new Response(null, { status: 400 })
    if (pathname.startsWith("/v1/")) return Response.json(answers[pathname] ?? { items: [] })
    const file = Bun.file(dist + pathname.slice(1))
    if (pathname !== "/" && (await file.exists())) {
      served.add(pathname.slice(1))
      return new Response(file)
    }
    if (/\.\w+$/.test(pathname)) return new Response(null, { status: 404 })
    served.add("index.html")
    return new Response(index, {
      headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": policy },
    })
  },
  websocket: {
    open: (socket) => void socket.send(JSON.stringify({ type: "ready", last_event_id: 0 })),
    message() {},
  },
})

const isCatalog = (code: string) =>
  /^(?:var|let|const) [\w$]+=JSON\.parse\(/.test(code) && /as messages\};?\s*$/.test(code)

async function firstLoad(browser: Browser, route: keyof typeof routes): Promise<Load> {
  const { heading, parts } = routes[route]
  const context = await browser.newContext({
    locale: "en-US",
    timezoneId: "UTC",
    serviceWorkers: "block",
    viewport: { width: 1440, height: 900 },
  })
  const page = await context.newPage()
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()))
  const pending = new Set<Request>()
  page.on("request", (request) => pending.add(request))
  page.on("requestfinished", (request) => pending.delete(request))
  page.on("requestfailed", (request) => pending.delete(request))
  served = new Set()
  try {
    await page.goto(new URL(route, server.url).href)
    await page.getByRole("heading", { level: 1, name: heading }).waitFor({ timeout: 60_000 })
    for (const part of parts) await page.locator(part).first().waitFor({ timeout: 60_000 })
    // Playwright's networkidle fires once, and on a slow machine before the lazy parts are asked for.
    await settled({
      files: () => served.size,
      pending: () => pending.size,
      pause: async () => {
        await page.waitForTimeout(100)
        await page.evaluate(() => new Promise<void>((resolve) => requestIdleCallback(() => resolve())))
      },
    })
  } catch (error) {
    errors.push(String(error))
  }
  await context.close()
  if (errors.length) throw new Error(`first load of ${route}: the page did not render\n${errors.join("\n")}`)
  const load: Load = { gzip: { html: 0, js: 0, css: 0 }, script: 0, catalogs: 0, files: 0 }
  for (const name of served) {
    const kind = /\.(html|js|css)$/.exec(name)?.[1] as keyof Load["gzip"] | undefined
    if (!kind) continue
    const bytes = await Bun.file(dist + name).bytes()
    load.files++
    load.gzip[kind] += gzipSync(bytes, { level: 6 }).length
    if (kind === "js") load[isCatalog(new TextDecoder().decode(bytes)) ? "catalogs" : "script"] += bytes.length
  }
  return load
}

const failures: string[] = []
const browser = await chromium.launch({ channel: "chrome" })
try {
  for (const route of Object.keys(routes) as (keyof typeof routes)[]) {
    const load = await firstLoad(browser, route).catch((error: Error) => void failures.push(error.message))
    if (!load) continue
    const { html, js, css } = load.gzip
    const measured = { gzip: html + js + css, script: load.script }
    console.log(
      `${route}: gzip ${measured.gzip} (HTML ${html}, JS ${js}, CSS ${css}), uncompressed JS ${load.script}, catalogs ${load.catalogs}, ${load.files} files`
    )
    const limits = budget[route]
    for (const [key, what] of [
      ["gzip", "gzip"],
      ["script", "uncompressed JS"],
    ] as const) {
      if (measured[key] > limits[key])
        failures.push(`first load of ${route}: ${what} ${measured[key]} bytes is over the budget of ${limits[key]}`)
    }
  }
} finally {
  await browser.close()
  await server.stop(true)
}
for (const failure of failures) console.error(failure)
process.exit(failures.length ? 1 : 0)
