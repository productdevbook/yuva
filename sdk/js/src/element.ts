import type { Messages } from "@lingui/core"
import { msg, plural } from "@lingui/core/macro"
import { controlsIn } from "./focus"
import { catalogFor, directionOf, resolveLocale, translatePlain } from "./i18n"
import type { components } from "./schema.gen"
import { addStyles } from "./styles"
import { countUpdates } from "./updates"
import {
  clearTab,
  contrastOn,
  launcherOf,
  readStored,
  readTab,
  writeStored,
  type ChatConfig,
  type IdentityTokenSource,
  type AppKind,
  type AppParams,
  type ComposeOptions,
  type ClientConversation,
  type Layout,
  type LauncherStyle,
  type PanelController,
  type PanelModule,
  type ProactiveController,
  type ProactiveMessage,
  type ProactiveModule,
  type Rating,
  type ClientInfo,
} from "./types"

type ClientInbox = components["schemas"]["ClientInbox"]

const dark = `
    --yuva-bg: #09090b;
    --yuva-deep: #121216;
    --yuva-fg: #fafafa;
    --yuva-muted: #a1a1aa;
    --yuva-faint: #8a8a93;
    --yuva-border: #1f1f23;
    --yuva-strong: #3a3a41;
    --yuva-ok: #4ade80;
    --yuva-warn: #facc15;
    --yuva-info: #60a5fa;
    --yuva-danger: #f87171;
    --yuva-brand: color-mix(in srgb, var(--yuva-accent) 60%, #ffffff);
    --yuva-wash: color-mix(in srgb, var(--yuva-accent) 18%, var(--yuva-bg));
    --yuva-shadow: 0 12px 40px rgb(0 0 0 / 0.5);
    color-scheme: dark;
`

const styles = `
:host {
  --yuva-accent: #2563eb;
  --yuva-on-accent: #ffffff;
  --yuva-bg: #ffffff;
  --yuva-deep: #f7f7f8;
  --yuva-fg: #0b0b0f;
  --yuva-muted: #52525b;
  --yuva-faint: #71717a;
  --yuva-border: #ececef;
  --yuva-strong: #d4d4d8;
  --yuva-ok: #15803d;
  --yuva-warn: #d97706;
  --yuva-info: #2563eb;
  --yuva-danger: #dc2626;
  --yuva-brand: var(--yuva-accent);
  --yuva-wash: color-mix(in srgb, var(--yuva-accent) 9%, var(--yuva-bg));
  --yuva-shadow: 0 12px 40px rgb(15 23 42 / 0.18);
  --yuva-font: "Geist", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --yuva-mono: "Geist Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  --yuva-bottom: calc(var(--yuva-offset-y, 20px) + env(safe-area-inset-bottom, 0px));
  color-scheme: light;
  position: fixed;
  bottom: var(--yuva-bottom);
  right: calc(var(--yuva-offset-x, 20px) + env(safe-area-inset-right, 0px));
  z-index: 2147483000;
  font-family: var(--yuva-font);
  font-size: 14px;
  line-height: 1.45;
  color: var(--yuva-fg);
}
:host([position="left"]) { right: auto; left: calc(var(--yuva-offset-x, 20px) + env(safe-area-inset-left, 0px)); }
:host([launcher="hidden"]) { --yuva-above: 0px; }
:host([theme="dark"]) {${dark}}
@media (prefers-color-scheme: dark) {
  :host(:not([theme="light"])) {${dark}}
}
:host([layout="embedded"]) {
  position: relative;
  inset: auto;
  z-index: auto;
  display: block;
  block-size: 100%;
}
.launcher {
  position: relative;
  display: grid;
  place-items: center;
  inline-size: 56px;
  block-size: 56px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--yuva-accent);
  color: var(--yuva-on-accent);
  box-shadow: var(--yuva-shadow);
  cursor: pointer;
}
.launcher:focus-visible { outline: 3px solid var(--yuva-accent); outline-offset: 3px; }
.badge {
  position: absolute;
  top: -4px;
  right: -4px;
  min-inline-size: 20px;
  block-size: 20px;
  padding-inline: 5px;
  box-sizing: border-box;
  border-radius: 10px;
  background: var(--yuva-danger);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  line-height: 20px;
  text-align: center;
}
.badge[hidden] { display: none; }
.panel {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-sizing: border-box;
  background: var(--yuva-bg);
  border: 1px solid var(--yuva-border);
  border-radius: 12px;
  position: relative;
}
.panel[hidden] { display: none; }
:host(:not([layout="embedded"])) .panel {
  position: absolute;
  bottom: var(--yuva-above, 72px);
  right: 0;
  inline-size: min(400px, calc(100vw - 20px - var(--yuva-offset-x, 20px) - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)));
  block-size: min(720px, calc(100dvh - 20px - env(safe-area-inset-top, 0px) - var(--yuva-bottom) - var(--yuva-above, 72px)));
  box-shadow: var(--yuva-shadow);
}
:host([position="left"]:not([layout="embedded"])) .panel { right: auto; left: 0; }
@media (max-width: 480px) {
  :host(:not([layout="embedded"])) .panel {
    position: fixed;
    inset: 0;
    inline-size: auto;
    block-size: auto;
    padding-block: env(safe-area-inset-top, 0px) env(safe-area-inset-bottom, 0px);
    border: 0;
    border-radius: 0;
  }
  :host([open-panel]:not([layout="embedded"])) .launcher { display: none; }
}
:host([layout="embedded"]) .panel {
  inline-size: 100%;
  block-size: 100%;
  min-block-size: 320px;
}
`

const chatIcon = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>`
const closeIcon = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`

export const scriptSrc = document.currentScript instanceof HTMLScriptElement ? document.currentScript.src : ""

export class YuvaChatElement extends HTMLElement {
  static observedAttributes = [
    "channel",
    "server",
    "layout",
    "launcher",
    "locale",
    "dir",
    "identity-token",
    "open",
    "app-version",
    "build",
    "client-info",
  ]
  static loadPanel: () => Promise<PanelModule>
  static loadProactive: () => Promise<ProactiveModule>

  #root: ShadowRoot
  #launcher: HTMLButtonElement | null = null
  #badge: HTMLElement | null = null
  #panel: HTMLElement
  #aside = document.createElement("div")
  #mounted: Promise<PanelController> | null = null
  #controller: Promise<PanelController> | null = null
  #chat: PanelController | null = null
  #proactive: ProactiveController | null = null
  #proactiveBoot = 0
  #settings: ClientInbox | null = null
  #settingsAt = 0
  #settingsLocale = ""
  #messages: Messages = {}
  #open = false
  #unread = 0
  #updates = 0
  #identity: IdentityTokenSource | null = null
  #refused = false
  #opener: Element | null = null
  #boots = 0
  #narrow = matchMedia("(max-width: 480px)")

  constructor() {
    super()
    this.#root = this.attachShadow({ mode: "open" })
    this.#panel = document.createElement("section")
    this.#panel.className = "panel"
    this.#panel.setAttribute("role", "dialog")
    this.#panel.hidden = true
    this.#panel.addEventListener("keydown", this.#onEscape)
  }

  get layout(): Layout {
    return this.getAttribute("layout") === "embedded" ? "embedded" : "launcher"
  }

  get channel(): string | null {
    return this.getAttribute("channel")
  }

  get server(): string {
    const base = this.getAttribute("server") || (scriptSrc ? new URL(scriptSrc).origin : location.origin)
    return base.replace(/\/+$/, "")
  }

  get locale(): string {
    return resolveLocale(this.getAttribute("locale"), navigator.language)
  }

  get isOpen(): boolean {
    return this.#open
  }

  get unread(): number {
    return this.#unread
  }

  setIdentityToken(source: IdentityTokenSource | null): void {
    this.#identity = source
    this.#proactive?.identityChanged()
    if (this.#controller) void this.#controller.then((controller) => controller.identityChanged())
  }

  async signOut(): Promise<void> {
    this.#identity = null
    this.removeAttribute("identity-token")
    this.#proactive?.identityChanged()
    if (this.channel) clearTab(this.channel)
    if (this.#controller) await (await this.#controller).signOut()
  }

  async rate(conversationId: string, rating: Rating, comment?: string): Promise<ClientConversation> {
    return (await this.#ensureController()).rate(conversationId, rating, comment)
  }

  async openApp(kind: AppKind, params?: AppParams): Promise<void> {
    await this.open()
    if (!this.#open) return
    await (await this.#ensureController()).openApp(kind, params)
  }

  async compose(options?: ComposeOptions): Promise<void> {
    await this.open()
    if (!this.#open) return
    await (await this.#ensureController()).compose(options?.text)
  }

  async #answer(message: ProactiveMessage): Promise<void> {
    await this.open()
    if (!this.#open) return
    await (await this.#ensureController()).answer?.(message)
  }

  connectedCallback(): void {
    document.addEventListener("keydown", this.#onTab)
    this.#narrow.addEventListener("change", this.#syncModal)
    this.#render()
    this.#boot()
  }

  #boot(): void {
    const boot = ++this.#boots
    const channel = this.channel
    if (this.layout === "embedded" || this.hasAttribute("open") || !channel) return
    const stored = readStored(channel)
    if (stored.launcher) this.#applyLauncher(stored.launcher)
    if (readTab(channel)?.open) return void this.#ensureController()
    const idle = () => {
      if (!this.isConnected || this.#controller || this.#boots !== boot) return
      if (stored.session) void this.#ensureController()
      else this.#styleLauncher(channel)
    }
    if ("requestIdleCallback" in window) requestIdleCallback(idle, { timeout: 3000 })
    else setTimeout(idle, 1000)
  }

  async #readSettings(channel: string): Promise<ClientInbox | null> {
    const response = await fetch(`${this.server}/client/v1/channels/${encodeURIComponent(channel)}`, {
      credentials: "omit",
      headers: { "Accept-Language": this.locale },
    })
    if (response.status === 403 || response.status === 404) this.#refuse()
    const inbox = response.ok ? ((await response.json()) as ClientInbox) : null
    return this.channel === channel ? inbox : null
  }

  #styleLauncher(channel: string): void {
    const { locale } = this
    this.#readSettings(channel)
      .then((inbox) => {
        if (!inbox || this.#controller) return
        this.#setSettings(inbox, locale)
        const launcher = launcherOf(inbox)
        this.#applyLauncher(launcher)
        writeStored(channel, { ...readStored(channel), launcher })
        if (inbox.chat.announce_updates)
          countUpdates(this.server, channel, inbox, this.locale)
            .then((count) => {
              if (this.#controller || this.channel !== channel) return
              this.#updates = count
              this.#syncLauncher()
            })
            .catch(() => undefined)
      })
      .catch(() => undefined)
  }

  disconnectedCallback(): void {
    document.removeEventListener("keydown", this.#onTab)
    this.#narrow.removeEventListener("change", this.#syncModal)
    this.#dropController()
  }

  #setSettings(inbox: ClientInbox, locale = this.locale): void {
    this.#settings = inbox
    this.#settingsAt = Date.now()
    this.#settingsLocale = locale
    this.#offerProactive()
  }

  #offerProactive(): void {
    const inbox = this.#settings
    if (!inbox) return
    const { channel, locale } = this
    if (this.#proactive) return this.#proactive.settings(inbox, locale === this.#settingsLocale ? this.#settingsAt : 0)
    const boot = this.#boots
    if (!channel || !this.#launcher || !inbox.chat.proactive_messages?.length || this.#proactiveBoot === boot) return
    this.#proactiveBoot = boot
    YuvaChatElement.loadProactive()
      .then(({ Proactive }) => {
        if (this.#boots !== boot) return
        this.#proactive = new Proactive({
          aside: this.#aside,
          config: () => this.#config(),
          signedIn: async () => !!(await this.#identityToken()),
          isOpen: () => this.#open,
          quiet: () => this.#quiet(channel),
          readSettings: () => this.#readSettings(channel),
          answer: (message) => void this.#answer(message),
        })
        this.#offerProactive()
      })
      .catch(() => {
        if (this.#boots === boot) this.#proactiveBoot = 0
      })
  }

  #quiet(channel: string): boolean {
    if (this.#controller) return !!this.#chat?.quiet?.()
    if (!readStored(channel).session) return true
    void this.#ensureController()
    return false
  }

  async #identityToken(): Promise<string | null> {
    return this.#identity ? ((await this.#identity()) ?? null) : this.getAttribute("identity-token")
  }

  #dropController(): void {
    this.#boots++
    this.#proactive?.destroy()
    this.#proactive = null
    this.#settings = null
    this.#chat = null
    const mounted = this.#mounted
    this.#mounted = null
    this.#controller = null
    if (mounted) void mounted.then((controller) => controller.destroy())
  }

  attributeChangedCallback(name: string, previous: string | null, value: string | null): void {
    if (!this.isConnected || previous === value) return
    if (name === "open") {
      void (value === null ? this.close() : this.#show(false))
      return
    }
    if (name === "identity-token") {
      this.#proactive?.identityChanged()
      if (this.#controller) void this.#controller.then((controller) => controller.identityChanged())
      return
    }
    if (name === "channel" || name === "server") {
      this.#dropController()
      this.#refused = false
      this.#render()
      this.#boot()
      return
    }
    if (name === "launcher") {
      this.#placeLauncher()
      this.#offerProactive()
      return
    }
    this.#render()
    this.#proactive?.update()
    if (this.#controller) void this.#controller.then((controller) => controller.update())
  }

  open(): Promise<void> {
    return this.#show(true)
  }

  async #show(focus: boolean): Promise<void> {
    if (this.#open || this.#refused) return
    this.#open = true
    this.#opener = focus ? document.activeElement : null
    this.toggleAttribute("open-panel", true)
    this.#syncLauncher()
    this.#proactive?.check()
    if ((await this.#reveal(focus)) && this.layout !== "embedded") this.#emit("yuva-open")
  }

  async #reveal(focus: boolean): Promise<boolean> {
    const current = this.#ensureController()
    const controller = await current
    if (!this.#open) return false
    if (current !== this.#controller) return this.isConnected && this.#reveal(focus)
    this.#panel.hidden = false
    controller.opened(focus)
    return true
  }

  close(): void {
    if (!this.#open || this.layout === "embedded") return
    const shown = !this.#panel.hidden
    const inside = this.#root.activeElement !== null
    this.#open = false
    this.toggleAttribute("open-panel", false)
    this.#panel.hidden = true
    this.#syncLauncher()
    if (this.#launcher) this.#launcher.focus()
    else if (inside && this.#opener instanceof HTMLElement) this.#opener.focus()
    if (this.#controller) void this.#controller.then((controller) => controller.closed())
    if (shown) this.#emit("yuva-close")
  }

  #emit(type: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }))
  }

  toggle(): Promise<void> | void {
    return this.#open ? this.close() : this.open()
  }

  #onEscape = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing) this.close()
  }

  #onTab = (event: KeyboardEvent): void => {
    if (event.key !== "Tab" || event.defaultPrevented || !this.#isModal() || this.#panel.hidden) return
    const controls = controlsIn(this.#panel)
    const edge = event.shiftKey ? controls[0] : controls.at(-1)
    const active = this.#root.activeElement
    const beyond = event.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING
    if (edge && active && active !== edge && !(edge.compareDocumentPosition(active) & beyond)) return
    event.preventDefault()
    ;(event.shiftKey ? controls.at(-1) : controls[0])?.focus()
  }

  #isModal(): boolean {
    return this.#open && this.layout === "launcher" && this.#narrow.matches
  }

  #syncModal = (): void => {
    this.#panel.setAttribute("aria-modal", String(this.#isModal()))
  }

  #config(): ChatConfig {
    const clientInfo: ClientInfo | false = this.getAttribute("client-info") === "off" ? false : {}
    if (clientInfo) {
      const app_version = this.getAttribute("app-version")
      const build = this.getAttribute("build")
      if (app_version) clientInfo.app_version = app_version
      if (build) clientInfo.build = build
    }
    const { channel, server, layout, locale } = this
    const launcher = layout === "launcher" && this.getAttribute("launcher") !== "hidden"
    return { channel, server, layout, launcher, locale, clientInfo }
  }

  #ensureController(): Promise<PanelController> {
    if (this.#controller) return this.#controller
    this.#mounted = YuvaChatElement.loadPanel().then(({ mount }) =>
      mount({
        panel: this.#panel,
        aside: this.#aside,
        config: () => this.#config(),
        identityToken: () => this.#identityToken(),
        isOpen: () => this.#open,
        open: () => this.open(),
        reopen: () => void this.#show(false),
        close: () => this.close(),
        setUnread: (count) => {
          this.#unread = count
          this.#syncLauncher()
          this.dispatchEvent(new CustomEvent("yuva-unread", { detail: { count } }))
          this.#proactive?.check()
        },
        setUpdates: (count) => {
          this.#updates = count
          this.#syncLauncher()
        },
        setLauncher: (style) => this.#applyLauncher(style),
        setSettings: (inbox) => this.#setSettings(inbox),
        refused: () => this.#refuse(),
        emit: (type, detail) => this.#emit(type, detail),
      })
    )
    const mounted = this.#mounted
    this.#controller = mounted.then(async (controller) => {
      await controller.ready
      if (this.#mounted === mounted) this.#chat = controller
      return controller
    })
    return this.#controller
  }

  #refuse(): void {
    if (this.#refused) return
    this.#refused = true
    console.warn(`Yuva: channel ${this.channel} is unknown or does not allow ${location.origin}`)
    const shown = this.layout === "launcher" && !this.#panel.hidden
    this.#open = false
    this.toggleAttribute("open-panel", false)
    this.#panel.hidden = true
    this.#dropController()
    this.#render()
    if (shown) this.#emit("yuva-close")
  }

  #applyLauncher(style: LauncherStyle): void {
    this.setAttribute("position", style.position === "left" ? "left" : "right")
    if (style.color && /^#[0-9a-f]{6}$/i.test(style.color)) {
      this.style.setProperty("--yuva-accent", style.color)
      this.style.setProperty("--yuva-on-accent", contrastOn(style.color))
    }
  }

  #render(): void {
    const locale = this.locale
    this.#messages = catalogFor(locale)
    this.setAttribute("lang", locale)
    const fallbackStyle = addStyles(this.#root, styles)
    const head = fallbackStyle ? [fallbackStyle] : []
    this.#panel.dir = this.#aside.dir = this.getAttribute("dir") ?? directionOf(locale)
    if (this.#refused) {
      this.#launcher = null
      this.#badge = null
      this.#root.replaceChildren()
      return
    }

    if (this.layout === "embedded") {
      this.#launcher = null
      this.#badge = null
      this.#root.replaceChildren(...head, this.#panel)
      this.#open = false
      void this.#show(false)
      return
    }

    this.#root.replaceChildren(...head, this.#aside, this.#panel)
    this.#placeLauncher()
    if (this.#open) {
      if (!this.#controller) void this.#reveal(false)
    } else if (this.hasAttribute("open")) void this.#show(false)
  }

  #placeLauncher(): void {
    this.#launcher?.remove()
    this.#launcher = null
    this.#badge = null
    if (this.#refused || this.layout === "embedded") return
    if (this.getAttribute("launcher") === "hidden") return this.#syncModal()
    const launcher = document.createElement("button")
    launcher.type = "button"
    launcher.className = "launcher"
    launcher.addEventListener("click", () => void this.toggle())
    launcher.addEventListener("keydown", this.#onEscape)
    this.#launcher = launcher
    this.#badge = document.createElement("span")
    this.#badge.className = "badge"
    this.#badge.setAttribute("aria-hidden", "true")
    this.#panel.before(launcher)
    this.#syncLauncher()
  }

  #syncLauncher(): void {
    this.#syncModal()
    const launcher = this.#launcher
    const badge = this.#badge
    if (!launcher || !badge) return
    const unread = this.#unread
    const count = unread > 0 ? unread : this.#updates
    launcher.setAttribute("aria-expanded", String(this.#open))
    launcher.setAttribute(
      "aria-label",
      this.#open
        ? translatePlain(this.#messages, msg`Close chat`)
        : unread > 0
          ? translatePlain(this.#messages, msg`Open chat, ${count} unread`)
          : count > 0
            ? translatePlain(
                this.#messages,
                msg`Open chat, ${plural(count, { one: "# update", other: "# updates" })}`,
                undefined,
                this.locale
              )
            : translatePlain(this.#messages, msg`Open chat`)
    )
    launcher.innerHTML = this.#open ? closeIcon : chatIcon
    badge.textContent = count > 9 ? "9+" : String(count)
    badge.hidden = this.#open || count === 0
    launcher.append(badge)
  }
}

export function define(): void {
  if (!customElements.get("yuva-chat")) customElements.define("yuva-chat", YuvaChatElement)
}
