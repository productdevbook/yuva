import type { IdentityTokenSource, YuvaClient } from "./client/client"
import type { components } from "./schema.gen"

export type { IdentityTokenSource }
export type Rating = components["schemas"]["Rating"]
export type ClientInfo = components["schemas"]["ClientInfo"]
export type ClientConversation = components["schemas"]["ClientConversation"]

export type Layout = "launcher" | "embedded"

export type LauncherMode = "hidden"

export type Theme = "light" | "dark" | "auto"

export interface ComposeOptions {
  text?: string
}

export interface ChatConversationDetail {
  conversationId: string
}

export interface LauncherStyle {
  position: "right" | "left"
  color?: string
}

export function launcherOf(inbox: components["schemas"]["ClientInbox"]): LauncherStyle {
  return { position: inbox.chat.launcher_position, color: inbox.chat.launcher_color ?? inbox.branding.color }
}

export function contrastOn(color: string): string {
  const n = Number.parseInt(color.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#111827" : "#ffffff"
}

export interface ChatConfig {
  channel: string | null
  server: string
  layout: Layout
  launcher: boolean
  locale: string
  clientInfo: ClientInfo | false
}

export type ProactiveMessage = components["schemas"]["ClientProactiveMessage"]

export interface ProactiveHost {
  aside: HTMLElement
  config(): ChatConfig
  signedIn(): Promise<boolean>
  isOpen(): boolean
  quiet(): boolean
  readSettings(): Promise<components["schemas"]["ClientInbox"] | null>
  answer(message: ProactiveMessage): void
}

export interface ProactiveController {
  settings(inbox: components["schemas"]["ClientInbox"], readAt: number): void
  check(): void
  update(): void
  identityChanged(): void
  destroy(): void
}

export interface ProactiveModule {
  Proactive: new (host: ProactiveHost) => ProactiveController
}

// yuva.js and yuva-chat.js are cached apart, so one can meet the other's previous release: a member added later is optional.
export interface PanelHost {
  panel: HTMLElement
  aside: HTMLElement
  config(): ChatConfig
  identityToken(): Promise<string | null>
  isOpen(): boolean
  open(): Promise<void>
  reopen(): void
  close(): void
  setUnread(count: number): void
  setUpdates(count: number): void
  setLauncher(style: LauncherStyle): void
  setSettings?(inbox: components["schemas"]["ClientInbox"]): void
  refused(): void
  emit(type: "yuva-conversation-started" | "yuva-message-sent", detail: ChatConversationDetail): void
}

export interface PanelController {
  ready: Promise<void>
  update(): void
  opened(focus: boolean): void
  closed(): void
  identityChanged(): void
  signOut(): Promise<void>
  openApp(kind: AppKind, params?: AppParams): Promise<void>
  compose(text?: string): Promise<void>
  answer?(message: ProactiveMessage): Promise<void>
  quiet?(): boolean
  rate(conversationId: string, rating: Rating, comment?: string): Promise<ClientConversation>
  destroy(): void
}

export interface PanelModule {
  mount(host: PanelHost): PanelController
}

export type AppKind = "feedback" | "status" | "subscribe" | "help" | "roadmap" | "whats-new"

export type View =
  | { kind: "home" }
  | { kind: "list" }
  | { kind: "thread"; id: string | null }
  | { kind: "app"; app: AppKind }

export interface AppParams {
  article?: string
  query?: string
  idea?: string
  entry?: string
}

export interface AppContext {
  root: Node
  client: YuvaClient
  inbox: components["schemas"]["ClientInbox"]
  locale: string
  mailingLists: boolean
  params: AppParams
  back(): void
  open(kind: AppKind, params?: AppParams): void
  ask(articleId?: string): void
  created(result: components["schemas"]["ClientConversationCreated"]): void
  viewConversation(id: string): void
  seenUpdates(): void
}

export interface AppHandle {
  element: HTMLElement
  destroy(): void
}

export interface AppsModule {
  mountApp(kind: AppKind, context: AppContext): Promise<AppHandle>
}

export interface StoredState {
  visitor_id?: string
  session?: { token: string; expires_at: string; sub: string | null }
  launcher?: LauncherStyle
  dismissed_status?: Record<string, string>
  whats_new_seen?: string
}

export function storageKey(channel: string): string {
  return `yuva:${channel}`
}

export function readStored(channel: string): StoredState {
  try {
    const raw = localStorage.getItem(storageKey(channel))
    return raw ? (JSON.parse(raw) as StoredState) : {}
  } catch {
    return {}
  }
}

export function writeStored(channel: string, state: StoredState): void {
  try {
    localStorage.setItem(storageKey(channel), JSON.stringify(state))
  } catch {}
}

export interface AnsweredMessage {
  id: string
  text: string
  at: string
}

export type AiChoice = "agent" | "person"

export interface TabState {
  sub: string | null
  open: boolean
  view: View
  drafts: Record<string, string>
  prefill?: string
  suggest_off?: boolean
  pre_chat_off?: boolean
  ai_choice?: AiChoice
  proactive?: AnsweredMessage
}

const maxDraft = 65_536

const tabKey = (channel: string): string => `${storageKey(channel)}:tab`

export function readTab(channel: string): TabState | null {
  try {
    const tab = JSON.parse(sessionStorage.getItem(tabKey(channel)) ?? "null") as TabState | null
    return tab?.view && tab.drafts ? tab : null
  } catch {
    return null
  }
}

export function writeTab(channel: string, tab: TabState): void {
  try {
    const drafts = Object.fromEntries(Object.entries(tab.drafts).map(([id, text]) => [id, text.slice(0, maxDraft)]))
    sessionStorage.setItem(
      tabKey(channel),
      JSON.stringify({ ...tab, drafts, prefill: tab.prefill?.slice(0, maxDraft) })
    )
  } catch {}
}

export function clearTab(channel: string): void {
  try {
    sessionStorage.removeItem(tabKey(channel))
  } catch {}
}
