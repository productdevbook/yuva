import {
  ApiError,
  call,
  createSubscription,
  mailingLists,
  type Fetch,
  type ClientMailingLists,
  type ClientSubscriptionAccepted,
  type ClientSubscriptionCreate,
  type ClientSubscriptionList,
  type ClientSubscriptionPut,
  type ClientSubscriptionStatus,
  type ClientContact,
  type ClientContactUpdate,
  type ClientConversation,
  type ClientConversationCreated,
  type ClientConversationPage,
  type ClientFeedbackCreate,
  type ClientHelp,
  type ClientHelpArticle,
  type ClientHelpCollectionDetail,
  type ClientHelpReaction,
  type ClientHelpSearchClick,
  type ClientHelpSearchResults,
  type ClientAttachmentLimits,
  type ClientInbox,
  type ClientRoadmap,
  type ClientWhatsNew,
  type ClientWhatsNewEntry,
  type IdeaStage,
  type ClientMessage,
  type ClientMessagePage,
  type ClientDiscussionCreate,
  type ClientDiscussionPostUpdate,
  type Discussion,
  type DiscussionDetail,
  type DiscussionPage,
  type DiscussionPost,
  type DiscussionPostCreate,
  type DiscussionSort,
  type ClientRatingCreate,
  type ClientReadState,
  type ClientRealtimeMessage,
  type ClientSession,
  type ClientInfo,
  type ClientSessionInfo,
  type ClientTranscript,
  type ClientTranscriptCreate,
  type PageRatingCreate,
  type Rating,
  type Request,
} from "./api"
import { freshConversation, freshConversations, freshMessage, freshMessages } from "./fresh"
import { Realtime } from "./realtime"
import { openReaderPopup, type ReaderSession, type ReaderSignInOptions } from "./reader"
import { jwtSubject } from "./subject"

export type IdentityTokenSource = () => string | null | undefined | Promise<string | null | undefined>

export interface YuvaStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface YuvaClientOptions {
  server: string
  channel: string
  identityToken?: IdentityTokenSource | null
  storage?: YuvaStorage | null
  fetch?: Fetch
  WebSocket?: typeof WebSocket
  idempotencyKeys?: boolean
  clientInfo?: ClientInfo | false
  locale?: string | null
}

export interface StoredState {
  visitor_id?: string
  session?: { token: string; expires_at: string; sub: string | null }
  [key: string]: unknown
}

export interface ConnectionState {
  state: "connecting" | "open" | "reconnecting" | "closed"
  attempt: number
}

export interface YuvaClientEvents {
  event: ClientRealtimeMessage
  conversationRemoved: { id: string }
  connection: ConnectionState
  session: { session: ClientSessionInfo; renewed: boolean }
  reader: ReaderSession | null
}

export interface MessageInput {
  body?: string
  files?: Blob[]
  client_id?: string
  page_url?: string | null
  page_title?: string
  ask_person?: boolean
  ai_consent?: boolean
}

export interface ConversationInput extends MessageInput {
  subject?: string
  help_article_id?: string
  proactive_message_id?: string
}

export interface HelpOptions {
  locale?: string
}

export interface HelpGetOptions extends HelpOptions {
  page?: string
}

export interface HelpSearchOptions extends HelpOptions {
  limit?: number
  final?: boolean
}

export interface Help {
  get(options?: HelpGetOptions): Promise<ClientHelp>
  search(q: string, options?: HelpSearchOptions): Promise<ClientHelpSearchResults>
  collection(id: string, options?: HelpOptions): Promise<ClientHelpCollectionDetail>
  article(id: string, options?: HelpOptions): Promise<ClientHelpArticle>
  react(articleId: string, input: ClientHelpReaction): Promise<void>
  click(input: ClientHelpSearchClick): Promise<void>
}

export interface Page {
  cursor?: string
  limit?: number
}

export interface DiscussionListOptions extends Page {
  sort?: DiscussionSort
}

export interface IdeaListOptions extends Page {
  stage?: IdeaStage
  sort?: "top" | "new"
  q?: string
}

export interface WhatsNewOptions extends Page {
  locale?: string
}

export interface IdeaInput {
  title: string
  body: string
}

export function storageKey(channel: string): string {
  return `yuva:${channel}`
}

export function readerStorageKey(server: string, channel: string): string {
  return `yuva:reader:${server} ${channel}`
}

export function randomId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("")
}

// Another character would make browsers preflight the header, which the server's CORS answer does not list.
function languageTag(locale: string | null | undefined): string | null {
  const tag = locale?.trim().replace(/_/g, "-").toLowerCase() ?? ""
  return tag.length <= 35 && /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/.test(tag) ? tag : null
}

function currentPage(): { page_url?: string; page_title?: string } {
  const location = globalThis.location
  if (!location || !/^https?:$/.test(location.protocol)) return {}
  const page_url = location.origin + location.pathname
  if (page_url.length > 2000) return {}
  const title = Array.from(globalThis.document?.title.trim() ?? "")
    .slice(0, 300)
    .join("")
    .trim()
  return title ? { page_url, page_title: title } : { page_url }
}

function defaultStorage(): YuvaStorage {
  try {
    const storage = globalThis.localStorage
    if (storage) return storage
  } catch {}
  const memory = new Map<string, string>()
  return { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => void memory.set(key, value) }
}

function query(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) if (value !== undefined) search.set(name, String(value))
  const text = search.toString()
  return text ? `?${text}` : ""
}

function quoted(value: string): string {
  return value.replace(/"/g, "%22").replace(/\r/g, "%0D").replace(/\n/g, "%0A")
}

// Built by hand with a boundary derived from client_id: a retry must send the same bytes, or the server
// treats the reused Idempotency-Key as a different request.
function multipart(fields: [string, string][], files: Blob[], boundary: string): Blob {
  const parts: BlobPart[] = []
  for (const [name, value] of fields)
    parts.push(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`)
  for (const file of files) {
    const filename = (file as File).name || "file"
    parts.push(
      `--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="${quoted(filename)}"\r\nContent-Type: ${file.type || "application/octet-stream"}\r\n\r\n`,
      file,
      "\r\n"
    )
  }
  parts.push(`--${boundary}--\r\n`)
  return new Blob(parts)
}

declare const YUVA_VERSION: string | undefined

async function detectClientInfo(): Promise<ClientInfo> {
  const nav = globalThis.navigator as
    | (Navigator & {
        userAgentData?: {
          platform?: string
          getHighEntropyValues(hints: string[]): Promise<{ platformVersion?: string }>
        }
      })
    | undefined
  const info: ClientInfo = {
    sdk_name: "yuva-js",
    sdk_version: typeof YUVA_VERSION === "string" ? YUVA_VERSION : undefined,
    platform: "web",
  }
  if (!nav) return info
  info.device_locale = nav.language
  info.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const screen = globalThis.screen
  if (screen) info.screen = `${screen.width}x${screen.height}`
  const data = nav.userAgentData
  if (data?.platform) info.os = data.platform
  try {
    info.os_version = (await data?.getHighEntropyValues(["platformVersion"]))?.platformVersion
  } catch {}
  return info
}

export class YuvaClient {
  readonly server: string
  readonly channel: string
  #fetch: Fetch
  #socketClass: typeof WebSocket | undefined
  #storage: YuvaStorage
  #identity: IdentityTokenSource | null
  #idempotencyKeys: boolean
  #clientInfo: ClientInfo | false
  #locale: string | null
  #token: string | null = null
  #session: ClientSessionInfo | null = null
  #starting: Promise<ClientSessionInfo> | null = null
  #renewing: Promise<void> | null = null
  #visit = 0
  #realtime: Realtime | null = null
  #answers = new Set<ClientRealtimeMessage[]>()
  #reader: ReaderSession | null | undefined
  #handlers = new Map<keyof YuvaClientEvents, Set<(value: never) => void>>()

  readonly help: Help = {
    get: (options = {}) => this.#helpCall(`${query({ ...options })}`),
    search: (q, options = {}) => this.#helpCall(`/search${query({ q, ...options })}`),
    collection: (id, options = {}) => this.#helpCall(`/collections/${encodeURIComponent(id)}${query({ ...options })}`),
    article: (id, options = {}) => this.#helpCall(`/articles/${encodeURIComponent(id)}${query({ ...options })}`),
    react: (articleId, input) =>
      this.#helpCall(`/articles/${encodeURIComponent(articleId)}/reactions`, { method: "POST", json: input }),
    click: (input) => this.#helpCall("/searches/click", { method: "POST", json: input }),
  }

  constructor(options: YuvaClientOptions) {
    this.server = options.server.replace(/\/+$/, "")
    this.channel = options.channel
    this.#fetch = options.fetch ?? ((url, init) => fetch(url, init))
    this.#socketClass = options.WebSocket ?? globalThis.WebSocket
    this.#storage = options.storage ?? defaultStorage()
    this.#identity = options.identityToken ?? null
    this.#clientInfo = options.clientInfo ?? {}
    this.#locale = languageTag(options.locale)
    // Servers up to 0.0.3 do not list Idempotency-Key in their /client/v1 CORS headers, so browsers would fail the preflight.
    this.#idempotencyKeys =
      options.idempotencyKeys ?? typeof (globalThis as { document?: unknown }).document === "undefined"
  }

  get session(): ClientSessionInfo | null {
    return this.#session
  }

  get attachments(): ClientAttachmentLimits | null {
    return this.#session?.inbox.attachments ?? null
  }

  get token(): string | null {
    return this.#token
  }

  get connected(): boolean {
    return this.#realtime?.connected ?? false
  }

  get locale(): string | null {
    return this.#locale
  }

  setLocale(locale: string | null): void {
    const tag = languageTag(locale)
    if (tag === this.#locale) return
    this.#locale = tag
    this.#realtime?.restart()
  }

  setClientInfo(clientInfo: ClientInfo | false): void {
    this.#clientInfo = clientInfo
  }

  on<K extends keyof YuvaClientEvents>(type: K, handler: (value: YuvaClientEvents[K]) => void): () => void {
    let set = this.#handlers.get(type)
    if (!set) this.#handlers.set(type, (set = new Set()))
    set.add(handler as (value: never) => void)
    return () => void set.delete(handler as (value: never) => void)
  }

  #emit<K extends keyof YuvaClientEvents>(type: K, value: YuvaClientEvents[K]): void {
    for (const handler of this.#handlers.get(type) ?? []) (handler as (value: YuvaClientEvents[K]) => void)(value)
  }

  stored(): StoredState {
    try {
      const raw = this.#storage.getItem(storageKey(this.channel))
      return raw ? (JSON.parse(raw) as StoredState) : {}
    } catch {
      return {}
    }
  }

  #store(state: StoredState): void {
    try {
      this.#storage.setItem(storageKey(this.channel), JSON.stringify(state))
    } catch {}
  }

  async channelSettings(): Promise<ClientInbox> {
    const locale = this.#locale
    const inbox = await this.#call<ClientInbox>(`/client/v1/channels/${encodeURIComponent(this.channel)}`)
    return locale === this.#locale ? inbox : this.channelSettings()
  }

  ratePage(input: PageRatingCreate): Promise<void> {
    return this.#call(`/client/v1/channels/${encodeURIComponent(this.channel)}/page-ratings`, {
      method: "POST",
      json: input,
    })
  }

  lists(): Promise<ClientMailingLists> {
    return mailingLists(this.#fetch, this.server, this.channel)
  }

  subscribe(input: ClientSubscriptionCreate): Promise<ClientSubscriptionAccepted> {
    return createSubscription(this.#fetch, this.server, this.channel, input)
  }

  subscriptions(): Promise<ClientSubscriptionList> {
    return this.#authed("/client/v1/subscriptions")
  }

  subscribeList(listId: string, input: ClientSubscriptionPut): Promise<ClientSubscriptionStatus> {
    return this.#authed(`/client/v1/subscriptions/${encodeURIComponent(listId)}`, { method: "PUT", json: input })
  }

  unsubscribeList(listId: string): Promise<void> {
    return this.#authed(`/client/v1/subscriptions/${encodeURIComponent(listId)}`, { method: "DELETE" })
  }

  setIdentityToken(source: IdentityTokenSource | null): void {
    this.#identity = source
    this.reset()
  }

  start(): Promise<ClientSessionInfo> {
    if (this.#session) return Promise.resolve(this.#session)
    this.#starting ??= this.#open(false)
      .then((session) => {
        this.#emit("session", { session, renewed: false })
        return session
      })
      .finally(() => {
        this.#starting = null
      })
    return this.#starting
  }

  async refresh(): Promise<ClientSessionInfo> {
    const locale = this.#locale
    const info = await this.#authed<ClientSessionInfo>("/client/v1/session")
    if (locale !== this.#locale) return this.refresh()
    this.#session = { ...this.#session, ...info }
    this.#emit("session", { session: this.#session, renewed: false })
    return this.#session
  }

  reset(): void {
    this.#visit++
    this.#realtime?.stop()
    this.#realtime?.reset()
    this.#starting = null
    this.#renewing = null
    this.#token = null
    this.#session = null
  }

  async signOut(): Promise<void> {
    const token = this.#token
    this.reset()
    const stored = this.stored()
    delete stored.session
    this.#store(stored)
    if (token) await this.#call("/client/v1/session", { method: "DELETE", token }).catch(() => undefined)
  }

  async connect(): Promise<void> {
    if (!this.#socketClass) throw new Error("Yuva: no WebSocket in this runtime; pass options.WebSocket")
    await this.start()
    this.#realtime ??= new Realtime(this.server, this.#socketClass, {
      token: () => this.#token,
      locale: () => this.#locale,
      event: (message) => {
        if (message.type === "ready") this.#emit("connection", { state: "open", attempt: 0 })
        if (message.type === "inbox.updated" && this.#session) this.#session = { ...this.#session, inbox: message.data }
        if (message.type === "contact.updated" && this.#session)
          this.#session = { ...this.#session, contact: message.data }
        for (const frames of this.#answers) frames.push(message)
        this.#emit("event", message)
        if (message.type === "conversation.removed") this.#emit("conversationRemoved", { id: message.data.id })
      },
      sessionEnded: () => void this.#renew().catch(() => this.#realtime?.nudge()),
      reconnecting: (attempt) => {
        this.#emit("connection", { state: "reconnecting", attempt })
        if (attempt === 2) void this.#authed("/client/v1/session").catch(() => undefined)
      },
    })
    if (!this.#realtime.connected) this.#emit("connection", { state: "connecting", attempt: 0 })
    this.#realtime.start()
  }

  disconnect(): void {
    this.#realtime?.stop()
    this.#emit("connection", { state: "closed", attempt: 0 })
  }

  reconnect(): void {
    this.#realtime?.nudge()
  }

  // An answer is a snapshot: what realtime brought while it was on its way is newer and stays.
  async #fresh<T>(answer: () => Promise<T>, update: (value: T, frames: ClientRealtimeMessage[]) => T): Promise<T> {
    const frames: ClientRealtimeMessage[] = []
    this.#answers.add(frames)
    try {
      return update(await answer(), frames)
    } finally {
      this.#answers.delete(frames)
    }
  }

  #freshStart(answer: () => Promise<ClientConversationCreated>): Promise<ClientConversationCreated> {
    return this.#fresh(answer, (created, frames) =>
      frames.length === 0
        ? created
        : {
            ...created,
            conversation: freshConversation(created.conversation, frames),
            message: freshMessage(created.message, frames),
          }
    )
  }

  listConversations(page: Page = {}): Promise<ClientConversationPage> {
    return this.#fresh<ClientConversationPage>(
      () => this.#authed(`/client/v1/conversations${query({ ...page })}`),
      (answer, frames) =>
        frames.length === 0 ? answer : { ...answer, items: freshConversations(answer.items, frames, !page.cursor) }
    )
  }

  getConversation(id: string): Promise<ClientConversation> {
    return this.#fresh<ClientConversation>(
      () => this.#authed(`/client/v1/conversations/${encodeURIComponent(id)}`),
      freshConversation
    )
  }

  startConversation(input: ConversationInput): Promise<ClientConversationCreated> {
    const request = input.page_url === undefined ? { ...input, ...currentPage() } : input
    const sent = this.#messageRequest(request)
    return this.#freshStart(() => this.#authed("/client/v1/conversations", sent))
  }

  listMessages(conversationId: string, page: Page & { order?: "asc" | "desc" } = {}): Promise<ClientMessagePage> {
    return this.#fresh<ClientMessagePage>(
      () =>
        this.#authed(`/client/v1/conversations/${encodeURIComponent(conversationId)}/messages${query({ ...page })}`),
      (answer, frames) => {
        if (frames.length === 0) return answer
        const newest =
          page.order === "desc" ? (page.cursor ? undefined : "first") : answer.next_cursor ? undefined : "last"
        return { ...answer, items: freshMessages(answer.items, frames, conversationId, newest) }
      }
    )
  }

  sendMessage(conversationId: string, input: MessageInput): Promise<ClientMessage> {
    const page = this.#clientInfo === false || input.page_url !== undefined ? {} : currentPage()
    const sent = this.#messageRequest({ ...input, ...page })
    return this.#fresh<ClientMessage>(
      () => this.#authed(`/client/v1/conversations/${encodeURIComponent(conversationId)}/messages`, sent),
      freshMessage
    )
  }

  askPerson(conversationId: string, input: MessageInput = {}): Promise<ClientMessage> {
    const body = input.body ?? "I'd like to talk to a person."
    return this.sendMessage(conversationId, { ...input, body, ask_person: true })
  }

  markRead(conversationId: string, messageId?: string): Promise<ClientReadState> {
    return this.#authed(`/client/v1/conversations/${encodeURIComponent(conversationId)}/read`, {
      method: "POST",
      json: messageId ? { message_id: messageId } : {},
    })
  }

  rate(conversationId: string, rating: Rating, comment?: string): Promise<ClientConversation> {
    const body: ClientRatingCreate = { rating, comment: comment?.trim() || undefined }
    return this.#fresh<ClientConversation>(
      () =>
        this.#authed(`/client/v1/conversations/${encodeURIComponent(conversationId)}/rating`, {
          method: "POST",
          json: body,
        }),
      freshConversation
    )
  }

  sendTranscript(conversationId: string, email?: string): Promise<ClientTranscript> {
    const body: ClientTranscriptCreate = { email: email?.trim() || undefined }
    return this.#authed(`/client/v1/conversations/${encodeURIComponent(conversationId)}/transcript`, {
      method: "POST",
      json: body,
    })
  }

  setTyping(conversationId: string, typing: boolean): Promise<void> {
    return this.#authed(`/client/v1/conversations/${encodeURIComponent(conversationId)}/typing`, {
      method: "POST",
      json: { typing },
    })
  }

  setEmail(email: string): Promise<ClientContact> {
    return this.#authed("/client/v1/contact/email", { method: "PUT", json: { email } })
  }

  updateContact(input: ClientContactUpdate): Promise<ClientContact> {
    return this.#authed("/client/v1/contact", { method: "PUT", json: input })
  }

  attachment(id: string): Promise<Blob> {
    return this.#authed(`/client/v1/attachments/${encodeURIComponent(id)}`, { blob: true })
  }

  sendFeedback(input: ClientFeedbackCreate & { files?: Blob[] }): Promise<ClientConversationCreated> {
    const { files = [], ...fields } = input
    const client_id = fields.client_id ?? randomId()
    const headers = this.#idempotency(client_id)
    if (files.length === 0)
      return this.#freshStart(() =>
        this.#authed("/client/v1/feedback", { method: "POST", headers, json: { ...fields, client_id } })
      )
    const scalars = Object.entries({ ...fields, client_id })
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([name, value]): [string, string] => [name, String(value)])
    const boundary = `yuva-${client_id.replace(/[^\w-]/g, "").slice(0, 60)}-${client_id.length}`
    headers["Content-Type"] = `multipart/form-data; boundary=${boundary}`
    const body = multipart(scalars, files, boundary)
    return this.#freshStart(() => this.#authed("/client/v1/feedback", { method: "POST", headers, body }))
  }

  get reader(): ReaderSession | null {
    if (this.#reader === undefined) {
      try {
        const raw = this.#storage.getItem(readerStorageKey(this.server, this.channel))
        this.#reader = raw ? (JSON.parse(raw) as ReaderSession) : null
      } catch {
        this.#reader = null
      }
    }
    if (this.#reader && Date.parse(this.#reader.expires_at) <= Date.now() + 30_000) this.#setReader(null)
    return this.#reader
  }

  #setReader(reader: ReaderSession | null): void {
    const changed = this.#reader?.token !== reader?.token
    this.#reader = reader
    try {
      this.#storage.setItem(readerStorageKey(this.server, this.channel), reader ? JSON.stringify(reader) : "")
    } catch {}
    if (changed) this.#emit("reader", reader)
  }

  readerSignIn(options?: ReaderSignInOptions): Promise<ReaderSession> {
    return openReaderPopup(this.server, this.channel, options).then((reader) => {
      this.#setReader(reader)
      return reader
    })
  }

  setReader(reader: ReaderSession | null): void {
    this.#setReader(reader)
  }

  async readerSignOut(): Promise<void> {
    const token = this.reader?.token
    this.#setReader(null)
    if (token) await this.#call("/client/v1/reader-token", { method: "DELETE", token }).catch(() => undefined)
  }

  listDiscussions(page: string, options: DiscussionListOptions = {}): Promise<DiscussionPage> {
    return this.#discussionCall(
      `/client/v1/channels/${encodeURIComponent(this.channel)}/discussions${query({ page, ...options })}`,
      {},
      false
    )
  }

  roadmap(): Promise<ClientRoadmap> {
    return this.#call(`/client/v1/channels/${encodeURIComponent(this.channel)}/roadmap`)
  }

  whatsNew(options: WhatsNewOptions = {}): Promise<ClientWhatsNew> {
    return this.#call(`/client/v1/channels/${encodeURIComponent(this.channel)}/whats-new${query({ ...options })}`)
  }

  whatsNewEntry(id: string, options: HelpOptions = {}): Promise<ClientWhatsNewEntry> {
    return this.#call(
      `/client/v1/channels/${encodeURIComponent(this.channel)}/whats-new/${encodeURIComponent(id)}${query({ ...options })}`
    )
  }

  listIdeas(options: IdeaListOptions = {}): Promise<DiscussionPage> {
    return this.#discussionCall(
      `/client/v1/channels/${encodeURIComponent(this.channel)}/discussions${query({ kind: "idea", ...options })}`,
      {},
      false
    )
  }

  suggestIdea(input: IdeaInput): Promise<Discussion> {
    return this.startDiscussion({ kind: "idea", ...input })
  }

  getDiscussion(id: string): Promise<DiscussionDetail> {
    return this.#discussionCall(
      `/client/v1/channels/${encodeURIComponent(this.channel)}/discussions/${encodeURIComponent(id)}`,
      {},
      false
    )
  }

  startDiscussion(input: ClientDiscussionCreate): Promise<Discussion> {
    return this.#discussionCall("/client/v1/discussions", { method: "POST", json: input })
  }

  replyToDiscussion(discussionId: string, input: DiscussionPostCreate): Promise<DiscussionPost> {
    return this.#discussionCall(`/client/v1/discussions/${encodeURIComponent(discussionId)}/posts`, {
      method: "POST",
      json: input,
    })
  }

  editDiscussionPost(postId: string, input: ClientDiscussionPostUpdate): Promise<DiscussionPost> {
    return this.#discussionCall(`/client/v1/discussion-posts/${encodeURIComponent(postId)}`, {
      method: "PATCH",
      json: input,
    })
  }

  deleteDiscussionPost(postId: string): Promise<void> {
    return this.#discussionCall(`/client/v1/discussion-posts/${encodeURIComponent(postId)}`, { method: "DELETE" })
  }

  voteDiscussionPost(postId: string, voted = true): Promise<DiscussionPost> {
    return this.#discussionCall(`/client/v1/discussion-posts/${encodeURIComponent(postId)}/vote`, {
      method: voted ? "PUT" : "DELETE",
    })
  }

  followDiscussion(discussionId: string, following = true): Promise<void> {
    return this.#discussionCall(`/client/v1/discussions/${encodeURIComponent(discussionId)}/follow`, {
      method: following ? "PUT" : "DELETE",
    })
  }

  acceptDiscussionAnswer(discussionId: string, postId: string | null): Promise<Discussion> {
    const path = `/client/v1/discussions/${encodeURIComponent(discussionId)}/answer`
    return this.#discussionCall(path, postId ? { method: "PUT", json: { post_id: postId } } : { method: "DELETE" })
  }

  async discussionWriter(): Promise<"reader" | "contact" | null> {
    if (this.reader) return "reader"
    if (this.#session) return this.#session.contact.identified ? "contact" : null
    return (await this.#identity?.()) ? "contact" : null
  }

  async #discussionCall<T>(path: string, request: Request, write = true): Promise<T> {
    const reader = this.reader
    if (reader) {
      try {
        return await this.#call<T>(path, { ...request, token: reader.token })
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401 || this.#reader?.token !== reader.token) throw error
        this.#setReader(null)
        if (write) throw new ApiError(403, "sign_in_required")
      }
    }
    const writer = await this.discussionWriter()
    if (writer === "contact") return this.#authed<T>(path, request)
    if (write) throw new ApiError(403, "sign_in_required")
    return this.#call<T>(path, request)
  }

  #helpCall<T>(path: string, request?: Request): Promise<T> {
    return this.#call<T>(`/client/v1/channels/${encodeURIComponent(this.channel)}/help${path}`, request)
  }

  #idempotency(client_id: string): Record<string, string> {
    return this.#idempotencyKeys && /^[\x20-\x7e]{1,255}$/.test(client_id) ? { "Idempotency-Key": client_id } : {}
  }

  #messageRequest({ body, subject, files = [], client_id = randomId(), ...page }: ConversationInput): Request {
    const headers = this.#idempotency(client_id)
    const page_url = page.page_url ?? undefined
    const page_title = page_url ? page.page_title : undefined
    const { help_article_id, proactive_message_id, ask_person, ai_consent } = page
    if (files.length === 0)
      return {
        method: "POST",
        headers,
        json: {
          body,
          subject,
          client_id,
          page_url,
          page_title,
          help_article_id,
          proactive_message_id,
          ask_person,
          ai_consent,
        },
      }
    const fields: [string, string][] = []
    if (subject) fields.push(["subject", subject])
    if (body) fields.push(["body", body])
    fields.push(["client_id", client_id])
    if (page_url) fields.push(["page_url", page_url])
    if (page_title) fields.push(["page_title", page_title])
    if (help_article_id) fields.push(["help_article_id", help_article_id])
    if (proactive_message_id) fields.push(["proactive_message_id", proactive_message_id])
    if (ask_person) fields.push(["ask_person", "true"])
    if (ai_consent) fields.push(["ai_consent", "true"])
    const boundary = `yuva-${client_id.replace(/[^\w-]/g, "").slice(0, 60)}-${client_id.length}`
    headers["Content-Type"] = `multipart/form-data; boundary=${boundary}`
    return { method: "POST", headers, body: multipart(fields, files, boundary) }
  }

  #call<T>(path: string, request?: Request): Promise<T> {
    const headers = this.#locale ? { "Accept-Language": this.#locale, ...request?.headers } : request?.headers
    return call<T>(this.#fetch, this.server, path, { ...request, headers })
  }

  async #authed<T>(path: string, request: Request = {}, retry = true): Promise<T> {
    const visit = this.#visit
    // What one visitor wrote is never sent with the token of the next one.
    const left = () => !!request.method && visit !== this.#visit
    if (!this.#token) await this.start()
    if (left()) throw new ApiError(0, "visitor_changed")
    try {
      return await this.#call<T>(path, { ...request, token: this.#token })
    } catch (error) {
      if (!retry || !(error instanceof ApiError) || error.status !== 401 || left()) throw error
      await this.#renew()
      if (left()) throw error
      return this.#authed<T>(path, request, false)
    }
  }

  #renew(): Promise<void> {
    this.#renewing ??= (async () => {
      const session = await this.#open(true)
      if (this.#realtime) {
        this.#realtime.stop()
        this.#realtime.reset()
        this.#realtime.start()
      }
      this.#emit("session", { session, renewed: true })
    })().finally(() => {
      this.#renewing = null
    })
    return this.#renewing
  }

  async #open(fresh: boolean): Promise<ClientSessionInfo> {
    const stored = this.stored()
    const identity = (await this.#identity?.()) || null
    const subject = identity ? jwtSubject(identity) : null
    const saved = stored.session
    if (!fresh && saved && saved.sub === subject && Date.parse(saved.expires_at) > Date.now() + 60_000) {
      try {
        const info = await this.#call<ClientSessionInfo>("/client/v1/session", { token: saved.token })
        return this.#apply(info, saved.token, subject)
      } catch (error) {
        if (!(error instanceof ApiError) || (error.status !== 401 && error.status !== 403)) throw error
      }
    }
    const client_info = this.#clientInfo === false ? undefined : { ...(await detectClientInfo()), ...this.#clientInfo }
    const session = await this.#call<ClientSession>("/client/v1/session", {
      method: "POST",
      json: {
        channel_key: this.channel,
        identity_token: identity ?? undefined,
        visitor_id: stored.visitor_id,
        client_info,
      },
    })
    const { token, ...info } = session
    return this.#apply(info, token, subject)
  }

  #apply(info: ClientSessionInfo, token: string, subject: string | null): ClientSessionInfo {
    this.#token = token
    this.#session = info
    const stored = this.stored()
    stored.session = { token, expires_at: info.expires_at, sub: subject }
    if (info.visitor_id) stored.visitor_id = info.visitor_id
    else if (info.contact.identified) delete stored.visitor_id
    this.#store(stored)
    return info
  }
}

export function createYuvaClient(options: YuvaClientOptions): YuvaClient {
  return new YuvaClient(options)
}
