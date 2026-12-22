import type { MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import type { ClientConversation, ClientInbox, ClientMessage } from "../client/api"
import { storageKey, type PanelHost } from "../types"
import type { Bubble } from "./bubble"
import { el, pause, plainText, time } from "./helpers"
import { Sound } from "./sound"

declare const YUVA_CHAT_BUBBLE: string | undefined

type BubbleModule = typeof import("./bubble")

const loadBubble = (): Promise<BubbleModule> =>
  typeof YUVA_CHAT_BUBBLE === "string"
    ? (import(/* @vite-ignore */ new URL(YUVA_CHAT_BUBBLE, import.meta.url).href) as Promise<BubbleModule>)
    : import("./bubble")

type MarkState = "previewed" | "dismissed" | "read"

interface Mark {
  at: string
  state: MarkState
}

interface StoredReplies {
  muted?: boolean
  sounded?: string
  marks?: Record<string, Mark>
}

export interface RepliesContext {
  host: PanelHost
  channel: string
  t(descriptor: MessageDescriptor): string
  inbox(): ClientInbox | null
  unread(conversationId: string): boolean
  open(conversationId: string): void
  changed(): void
}

const maxMarks = 50
const soundWait = 300
const lockHold = 200
const ranks = { previewed: 0, dismissed: 1, read: 2 }
const memory = new Map<string, string>()
const listeners = new Set<(key: string) => void>()

const isReply = (type: ClientMessage["author"]["type"]): boolean => type === "member" || type === "bot"
const covers = (at: string | undefined, message: { created_at: string }): boolean =>
  at !== undefined && time(at) >= time(message.created_at)

export class Replies {
  #context: RepliesContext
  #key: string
  #sound = new Sound()
  #live = el("div", "sr")
  #shown: ClientMessage | null = null
  #bubble: Bubble | null = null
  #destroyed = false

  constructor(context: RepliesContext) {
    this.#context = context
    this.#key = `${storageKey(context.channel)}:replies`
    this.#live.setAttribute("aria-live", "polite")
    listeners.add(this.#onStored)
    window.addEventListener("storage", this.#onStorage)
    document.addEventListener("visibilitychange", this.#onVisible)
  }

  destroy(): void {
    this.#destroyed = true
    this.hide()
    this.#sound.destroy()
    this.#bubble?.element.remove()
    this.#live.remove()
    listeners.delete(this.#onStored)
    window.removeEventListener("storage", this.#onStorage)
    document.removeEventListener("visibilitychange", this.#onVisible)
  }

  get muted(): boolean {
    return this.#read().muted ?? false
  }

  mute(muted: boolean): void {
    this.#write({ ...this.#read(), muted })
  }

  forget(): void {
    const { muted } = this.#read()
    this.#write({ muted })
  }

  inboxChanged(): void {
    const chat = this.#context.inbox()?.chat
    this.#sound.enable(!!chat?.reply_sound)
    if (chat && !chat.reply_preview) this.hide()
    if (chat?.reply_preview && this.#context.host.config().launcher) this.#place(this.#live)
  }

  arrived(message: ClientMessage): void {
    if (message.redacted || !isReply(message.author.type)) return
    void this.#ring(message)
    void this.preview(message)
  }

  updated(message: ClientMessage): void {
    if (this.#shown?.id !== message.id) return
    if (message.redacted) return this.hide()
    this.#shown = message
    this.draw()
  }

  waiting(conversation: ClientConversation): boolean {
    const last = conversation.last_message
    if (!this.#previews() || !conversation.unread || !last || last.redacted || !isReply(last.author_type)) return false
    return !covers(this.#read().marks?.[conversation.id]?.at, last)
  }

  readElsewhere(conversation: ClientConversation): boolean {
    const mark = this.#read().marks?.[conversation.id]
    return mark?.state === "read" && covers(mark.at, conversation.last_message ?? conversation)
  }

  markRead(conversation: ClientConversation): void {
    this.#mark(conversation.id, conversation.last_message?.created_at ?? conversation.created_at, "read")
  }

  async preview(message: ClientMessage): Promise<void> {
    if (message.redacted || !isReply(message.author.type) || !this.#wanted(message)) return
    const shown = this.#shown
    if (shown && (shown.id === message.id || time(shown.created_at) > time(message.created_at))) return
    this.#shown = message
    this.#place(this.#live)
    const module = await loadBubble().catch(() => null)
    if (this.#shown?.id !== message.id) return
    if (!module || !this.#wanted(message)) return this.hide()
    if (!this.#bubble) {
      const root = this.#context.host.aside.getRootNode()
      this.#bubble = module.createBubble(root, this.#open, this.#dismiss)
    }
    this.draw()
    this.#place(this.#bubble.element)
    const { name, text } = this.#words(this.#shown)
    this.#live.textContent = `${name}: ${text}`
    this.#onVisible()
  }

  draw(): void {
    if (!this.#shown || !this.#bubble) return
    const { t } = this.#context
    this.#bubble.set({ label: t(msg`New reply`), dismiss: t(msg`Dismiss`), ...this.#words(this.#shown) })
    this.#bubble.element.hidden = false
  }

  sync(): void {
    if (this.#shown && !this.#context.unread(this.#shown.conversation_id)) this.hide()
  }

  hide(): void {
    this.#shown = null
    this.#live.textContent = ""
    const element = this.#bubble?.element
    if (!element || element.hidden) return
    const root = element.getRootNode() as Document | ShadowRoot
    const held = element.contains(root.activeElement)
    element.hidden = true
    if (held) root.querySelector<HTMLElement>(".launcher")?.focus()
  }

  #words(message: ClientMessage): { name: string; text: string } {
    return {
      name: message.author.name || this.#context.inbox()?.name || "",
      text: plainText(message.body).slice(0, 200) || this.#context.t(msg`Attachment`),
    }
  }

  #place(node: HTMLElement): void {
    const { aside } = this.#context.host
    if (node.parentNode === aside) return
    aside.prepend(node)
  }

  #previews(): boolean {
    const { host, inbox } = this.#context
    return !this.#destroyed && host.config().launcher && !host.isOpen() && !!inbox()?.chat.reply_preview
  }

  #wanted(message: ClientMessage): boolean {
    const id = message.conversation_id
    const mark = this.#read().marks?.[id]
    return (
      this.#previews() && this.#context.unread(id) && !(mark && mark.state !== "previewed" && covers(mark.at, message))
    )
  }

  #open = (): void => {
    const id = this.#shown?.conversation_id
    if (id) this.#context.open(id)
  }

  #dismiss = (): void => {
    const shown = this.#shown
    if (!shown) return
    this.hide()
    this.#mark(shown.conversation_id, shown.created_at, "dismissed")
  }

  #onVisible = (): void => {
    const shown = this.#shown
    if (!shown || !this.#bubble || document.visibilityState !== "visible") return
    this.#mark(shown.conversation_id, shown.created_at, "previewed")
  }

  async #ring(message: ClientMessage): Promise<void> {
    const { host, inbox } = this.#context
    if (!inbox()?.chat.reply_sound) return
    if (host.isOpen() && document.visibilityState === "visible") {
      this.#takeSound(message)
      return
    }
    // A tab that shows the open chat takes the reply first, so another tab does not ring for it.
    await pause(soundWait)
    const { muted, sounded, marks } = this.#read()
    const mark = marks?.[message.conversation_id]
    if (muted || covers(sounded, message) || (mark?.state === "read" && covers(mark.at, message))) return
    if ((await this.#sound.ready()) && (await this.#claimSound(message))) this.#sound.play()
    this.#sound.rest()
  }

  #takeSound(message: ClientMessage): boolean {
    const stored = this.#read()
    if (covers(stored.sounded, message)) return false
    this.#write({ ...stored, sounded: message.created_at })
    return true
  }

  #claimSound(message: ClientMessage): Promise<boolean> {
    if (!navigator.locks) return Promise.resolve(this.#takeSound(message))
    return new Promise((resolve) => {
      navigator.locks
        .request(`${this.#key}:sound`, async () => {
          const taken = this.#takeSound(message)
          resolve(taken)
          // Another tab's process sees the write a moment later.
          if (taken) await pause(lockHold)
        })
        .catch(() => resolve(this.#takeSound(message)))
    })
  }

  #mark(id: string, at: string, state: MarkState): void {
    const stored = this.#read()
    const mark = stored.marks?.[id]
    if (mark && (time(mark.at) > time(at) || (time(mark.at) === time(at) && ranks[mark.state] >= ranks[state]))) return
    const marks = Object.entries({ ...stored.marks, [id]: { at, state } })
      .sort(([, a], [, b]) => time(b.at) - time(a.at))
      .slice(0, maxMarks)
    this.#write({ ...stored, marks: Object.fromEntries(marks) })
  }

  #read(): StoredReplies {
    try {
      return (
        (JSON.parse(memory.get(this.#key) ?? localStorage.getItem(this.#key) ?? "{}") as StoredReplies | null) ?? {}
      )
    } catch {
      return {}
    }
  }

  #write(stored: StoredReplies): void {
    const text = JSON.stringify(stored)
    try {
      localStorage.setItem(this.#key, text)
    } catch {
      memory.set(this.#key, text)
    }
    for (const listener of listeners) listener(this.#key)
  }

  #onStorage = (event: StorageEvent): void => {
    if (event.key) this.#onStored(event.key)
  }

  #onStored = (key: string): void => {
    if (key !== this.#key) return
    if (this.#shown && !this.#wanted(this.#shown)) this.hide()
    this.#context.changed()
  }
}
