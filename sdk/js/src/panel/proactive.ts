import type { Messages } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import type { ClientInbox } from "../client/api"
import { translate } from "../translate"
import { storageKey, type ProactiveController, type ProactiveHost, type ProactiveMessage } from "../types"
import { createBubble, type Bubble } from "./bubble"
import { el, plainText } from "./helpers"
import { loadMessages } from "./messages"

const settingsAge = 5 * 60_000
const retryGap = 60_000
const maxSeen = 50
const memory = new Map<string, string>()

export function matchesPath(pattern: string, path: string): boolean {
  const [first = "", ...parts] = pattern.split("*")
  const last = parts.pop()
  if (last === undefined) return path === pattern
  if (!path.startsWith(first)) return false
  let at = first.length
  for (const part of parts) {
    const found = path.indexOf(part, at)
    if (found < 0) return false
    at = found + part.length
  }
  return path.length - last.length >= at && path.endsWith(last)
}

function readable(path: string): string {
  try {
    return decodeURI(path)
  } catch {
    return path
  }
}

export class Proactive implements ProactiveController {
  #host: ProactiveHost
  #key: string
  #inbox: ClientInbox | null = null
  #readAt = 0
  #retryAt = 0
  #path = ""
  #elapsed = 0
  #since = 0
  #locale: string
  #messages: Messages = {}
  #messagesFor = ""
  #offering = false
  #run = 0
  #shown: ProactiveMessage | null = null
  #bubble: Bubble | null = null
  #live = el("div", "sr")
  #timer: ReturnType<typeof setInterval>
  #destroyed = false

  constructor(host: ProactiveHost) {
    this.#host = host
    const { channel, locale } = host.config()
    this.#key = `${storageKey(channel ?? "")}:proactive`
    this.#locale = locale
    this.#live.setAttribute("aria-live", "polite")
    host.aside.append(this.#live)
    this.#timer = setInterval(this.check, 1000)
    window.addEventListener("popstate", this.check)
    window.addEventListener("hashchange", this.check)
    document.addEventListener("visibilitychange", this.check)
  }

  destroy(): void {
    this.#destroyed = true
    clearInterval(this.#timer)
    window.removeEventListener("popstate", this.check)
    window.removeEventListener("hashchange", this.check)
    document.removeEventListener("visibilitychange", this.check)
    this.#hide()
    this.#bubble?.element.remove()
    this.#live.remove()
  }

  settings(inbox: ClientInbox, readAt: number): void {
    this.#inbox = inbox
    this.#readAt = readAt
    this.check()
  }

  update(): void {
    const { locale } = this.#host.config()
    if (locale === this.#locale) return
    this.#locale = locale
    this.#run++
    this.#readAt = 0
    this.#retryAt = 0
    this.#hide()
  }

  identityChanged(): void {
    this.#run++
    this.#retryAt = 0
    if (!this.#inbox?.chat.allow_anonymous) this.#hide()
  }

  check = (): void => {
    if (this.#destroyed) return
    this.#count()
    const shown = this.#shown
    if (shown) {
      if (this.#host.isOpen()) this.#remember(shown)
      const current = this.#offered().find((message) => message.id === shown.id)
      if (this.#free() && current?.text === shown.text && this.#fits(current)) return
      this.#hide()
    }
    if (this.#next()) void this.#offer()
  }

  #count(): void {
    const now = Date.now()
    if (location.pathname !== this.#path) {
      this.#path = location.pathname
      this.#elapsed = 0
    } else if (this.#since) this.#elapsed += Math.max(0, now - this.#since)
    this.#since = document.visibilityState === "visible" ? now : 0
  }

  #offered(): ProactiveMessage[] {
    return this.#inbox?.chat.proactive_messages ?? []
  }

  #free(): boolean {
    return this.#host.config().launcher && !this.#host.isOpen() && this.#host.quiet()
  }

  #fits({ id, revision, url_patterns }: ProactiveMessage): boolean {
    const path = readable(this.#path)
    return (
      (this.#seen()[id] ?? -1) < revision &&
      url_patterns.some((pattern) => matchesPath(pattern, this.#path) || matchesPath(pattern, path))
    )
  }

  #next(): ProactiveMessage | undefined {
    if (this.#destroyed || !this.#since || !this.#free() || this.#stored("sessionStorage")) return
    return this.#offered().find((message) => this.#elapsed >= message.delay_seconds * 1000 && this.#fits(message))
  }

  async #offer(): Promise<void> {
    if (this.#offering || Date.now() < this.#retryAt) return
    this.#offering = true
    const run = this.#run
    const locale = this.#locale
    let ready = false
    try {
      ready = await this.#prepare(locale)
    } catch {}
    this.#offering = false
    if (run !== this.#run) return
    if (!ready) {
      this.#retryAt = Date.now() + retryGap
      return
    }
    this.#count()
    const next = this.#next()
    if (next) this.#show(next)
  }

  async #prepare(locale: string): Promise<boolean> {
    if (Date.now() - this.#readAt > settingsAge) {
      const inbox = await this.#host.readSettings()
      if (!inbox || locale !== this.#locale) return false
      this.#inbox = inbox
      this.#readAt = Date.now()
    }
    if (!this.#inbox?.chat.allow_anonymous && !(await this.#host.signedIn())) return false
    if (this.#messagesFor !== locale) {
      this.#messages = (await loadMessages(locale)) ?? {}
      this.#messagesFor = locale
    }
    return true
  }

  #show(message: ProactiveMessage): void {
    const { aside } = this.#host
    this.#bubble ??= createBubble(aside.getRootNode(), this.#open, this.#dismiss)
    const { element } = this.#bubble
    if (element.parentNode !== aside) aside.append(element)
    const name = this.#inbox?.name ?? ""
    const text = plainText(message.text).slice(0, 200)
    this.#shown = message
    this.#bubble.set({
      label: translate(this.#messages, msg`New message`, {}),
      dismiss: translate(this.#messages, msg`Dismiss`, {}),
      name,
      text,
    })
    element.hidden = false
    this.#live.textContent = `${name}: ${text}`
  }

  #hide(): void {
    this.#shown = null
    this.#live.textContent = ""
    this.#bubble?.hide()
  }

  #open = (): void => {
    const message = this.#shown
    if (!message) return
    this.#remember(message)
    this.#hide()
    this.#host.answer(message)
  }

  #dismiss = (): void => {
    if (!this.#shown) return
    this.#remember(this.#shown)
    this.#store("sessionStorage", "dismissed")
    this.#hide()
  }

  #seen(): Record<string, number> {
    try {
      return (JSON.parse(this.#stored("localStorage") ?? "null") as Record<string, number> | null) ?? {}
    } catch {
      return {}
    }
  }

  #remember({ id, revision }: ProactiveMessage): void {
    const others = Object.entries(this.#seen()).filter(([seen]) => seen !== id)
    const seen = [...others, [id, revision]].slice(-maxSeen)
    this.#store("localStorage", JSON.stringify(Object.fromEntries(seen)))
  }

  #stored(area: "localStorage" | "sessionStorage"): string | null {
    const kept = memory.get(`${area} ${this.#key}`)
    if (kept !== undefined) return kept
    try {
      return window[area].getItem(this.#key)
    } catch {
      return null
    }
  }

  #store(area: "localStorage" | "sessionStorage", value: string): void {
    try {
      window[area].setItem(this.#key, value)
    } catch {
      memory.set(`${area} ${this.#key}`, value)
    }
  }
}
