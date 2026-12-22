"use client"

import * as React from "react"
import {
  ApiError,
  createYuvaClient,
  type ClientAttachment,
  type ClientContact,
  type ClientContactUpdate,
  type ClientConversation,
  type ClientInbox,
  type ClientMessage,
  type ClientRealtimeMessage,
  type ConnectionState,
  type IdentityTokenSource,
  type YuvaClient,
} from "useyuva"
import { askFor, type YuvaChatAsk } from "@/lib/yuva-chat-utils"

type Rating = Parameters<YuvaClient["rate"]>[1]

const PAGE_SIZE = 30
const TYPING_REPEAT_MS = 3000
const TYPING_IDLE_MS = 5000
const TYPING_SHOWN_MS = 6000
const OPENING_RETRY_MS = 60_000
const RELOAD_WAIT_MS = 50
const MAX_TIMER_MS = 2 ** 31 - 1

export interface UseYuvaChatOptions {
  server?: string
  channel?: string
  client?: YuvaClient
  identityToken?: IdentityTokenSource | null
  helpArticleId?: string
}

export type YuvaChatAiChoice = "agent" | "person"

export type YuvaChatMessageStatus = "sent" | "sending" | "error"

export interface YuvaChatFile {
  name: string
  size: number
  type: string
}

export interface YuvaChatMessage {
  id: string
  clientId?: string
  direction: ClientMessage["direction"]
  author: ClientMessage["author"]
  body: string
  attachments: ClientAttachment[]
  redacted: boolean
  files: YuvaChatFile[]
  createdAt: string
  status: YuvaChatMessageStatus
  askPerson?: boolean
}

export interface YuvaChatDraft {
  body: string
  files: File[]
  name: string
  email: string
}

export type YuvaChatDraftChange = Partial<YuvaChatDraft> | ((draft: YuvaChatDraft) => Partial<YuvaChatDraft>)

export interface YuvaChatSendInput {
  body?: string
  files?: File[]
}

export interface YuvaChatState {
  loading: boolean
  error: unknown
  inbox: ClientInbox | null
  contact: ClientContact | null
  connection: ConnectionState["state"]
  conversations: ClientConversation[]
  hasMoreConversations: boolean
  loadMoreConversations(): Promise<void>
  activeId: string | null
  conversation: ClientConversation | null
  open(id: string | null): Promise<void>
  removed: boolean
  threadLoading: boolean
  messages: YuvaChatMessage[]
  hasEarlier: boolean
  loadEarlier(): Promise<void>
  typing: ClientMessage["author"] | null
  memberReadAt: string | null
  draft: YuvaChatDraft
  setDraft(change: YuvaChatDraftChange, conversationId?: string | null): void
  send(input: YuvaChatSendInput): Promise<void>
  retry(id: string): Promise<void>
  discard(id: string): void
  setTyping(on: boolean): void
  markRead(): Promise<void>
  rate(rating: Rating, comment?: string): Promise<void>
  openAttachment(attachment: ClientAttachment): Promise<void>
  saveEmail(email: string): Promise<void>
  asking: YuvaChatAsk | null
  saveDetails(details: ClientContactUpdate): Promise<void>
  skipDetails(): void
  aiFirst: NonNullable<ClientInbox["ai"]> | null
  aiChoice: YuvaChatAiChoice | null
  chooseAi(choice: YuvaChatAiChoice): void
  canAskPerson: boolean
  askPerson(body: string): Promise<void>
}

interface Thread {
  id: string | null
  choice: YuvaChatAiChoice | null
  creating: Promise<void> | null
}

interface Outgoing {
  local: YuvaChatMessage
  files: File[]
  thread: Thread
}

const threadOf = (id: string | null): Thread => ({ id, choice: null, creating: null })

const NEW_DRAFT = ""
const emptyDraft: YuvaChatDraft = { body: "", files: [], name: "", email: "" }

function moveDraft(drafts: Record<string, YuvaChatDraft>, from: string, to: string): Record<string, YuvaChatDraft> {
  const { [from]: draft, ...rest } = drafts
  const kept = rest[to]
  if (!draft || (kept && (kept.body || kept.files.length > 0 || kept.name || kept.email))) return rest
  return { ...rest, [to]: draft }
}

function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("")
}

function fromServer(message: ClientMessage): YuvaChatMessage {
  return {
    id: message.id,
    clientId: message.client_id,
    direction: message.direction,
    author: message.author,
    body: message.body,
    attachments: message.attachments,
    redacted: !!message.redacted,
    files: [],
    createdAt: message.created_at,
    status: "sent",
  }
}

const skippedKey = (client: YuvaClient) => `yuva:${client.channel}:pre-chat-skipped`

function readSkipped(client: YuvaClient): string | null {
  try {
    return sessionStorage.getItem(skippedKey(client))
  } catch {
    return null
  }
}

function writeSkipped(client: YuvaClient, contactId: string): void {
  try {
    sessionStorage.setItem(skippedKey(client), contactId)
  } catch {}
}

function preview(body: string): string {
  const text = body.replace(/\s+/g, " ").trim()
  return text.length > 140 ? `${text.slice(0, 137)}...` : text
}

function merge(list: YuvaChatMessage[], incoming: YuvaChatMessage): YuvaChatMessage[] {
  const at = list.findIndex(
    (item) => item.id === incoming.id || (!!incoming.clientId && item.clientId === incoming.clientId)
  )
  if (at < 0) return [...list, incoming].sort(byTime)
  const next = list.slice()
  next[at] = incoming
  return next.sort(byTime)
}

function byTime(a: YuvaChatMessage, b: YuvaChatMessage): number {
  const unsent = Number(a.status !== "sent") - Number(b.status !== "sent")
  return unsent || Date.parse(a.createdAt) - Date.parse(b.createdAt)
}

function upsertConversation(list: ClientConversation[], next: ClientConversation): ClientConversation[] {
  const rest = list.filter((item) => item.id !== next.id)
  return [next, ...rest].sort(
    (a, b) => Date.parse(b.last_message_at ?? b.created_at) - Date.parse(a.last_message_at ?? a.created_at)
  )
}

export function useYuvaChat({
  server,
  channel,
  client: given,
  identityToken,
  helpArticleId,
}: UseYuvaChatOptions): YuvaChatState {
  const identity = React.useRef(identityToken)
  const helpArticle = React.useRef(helpArticleId)
  React.useEffect(() => {
    identity.current = identityToken
    helpArticle.current = helpArticleId
  })
  const [own, setOwn] = React.useState<YuvaClient | null>(null)
  React.useEffect(() => {
    if (given || !server || !channel) {
      // oxlint-disable-next-line react/set-state-in-effect -- the client is made after mount, so the server and the first client render agree
      setOwn(null)
      return
    }
    setOwn(createYuvaClient({ server, channel, identityToken: () => identity.current?.() ?? null }))
  }, [given, server, channel])
  const client = given ?? own

  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<unknown>(null)
  const [inbox, setInbox] = React.useState<ClientInbox | null>(null)
  const [contact, setContact] = React.useState<ClientContact | null>(null)
  const [connection, setConnection] = React.useState<ConnectionState["state"]>("closed")
  const [conversations, setConversations] = React.useState<ClientConversation[]>([])
  const [conversationCursor, setConversationCursor] = React.useState<string | undefined>()
  const [activeId, setActiveId] = React.useState<string | null>(null)
  const [removed, setRemoved] = React.useState(false)
  const [threadLoading, setThreadLoading] = React.useState(false)
  const [messages, setMessages] = React.useState<YuvaChatMessage[]>([])
  const [messageCursor, setMessageCursor] = React.useState<string | undefined>()
  const [typing, setTypingAuthor] = React.useState<ClientMessage["author"] | null>(null)
  const [skippedBy, setSkippedBy] = React.useState<string | null>(null)
  const [aiChoice, setAiChoice] = React.useState<YuvaChatAiChoice | null>(null)
  const [drafts, setDrafts] = React.useState<Record<string, YuvaChatDraft>>({})
  const [, redraw] = React.useReducer((count: number) => count + 1, 0)

  const owner = React.useRef<YuvaClient | null>(null)
  const active = React.useRef<string | null>(null)
  const generation = React.useRef(0)
  const listed = React.useRef(conversations)
  React.useEffect(() => {
    listed.current = conversations
  }, [conversations])
  const visit = React.useRef(0)
  const fresh = React.useRef<Thread>(threadOf(null))
  const outbox = React.useRef(new Map<string, Outgoing>())
  const known = React.useRef(contact)
  React.useEffect(() => {
    known.current = contact
  }, [contact])
  const typingShown = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const typingOut = React.useRef({ on: false, at: 0, idle: null as ReturnType<typeof setTimeout> | null })

  const clearTypingShown = () => {
    if (typingShown.current) clearTimeout(typingShown.current)
    typingShown.current = null
  }

  const unsent = (id: string | null) =>
    [...outbox.current.values()].filter((item) => item.thread.id === id).map((item) => item.local)

  const forget = React.useCallback(() => {
    generation.current++
    active.current = null
    setActiveId(null)
    setMessages(unsent(null))
    setAiChoice(null)
    setMessageCursor(undefined)
    setThreadLoading(false)
    clearTypingShown()
    setTypingAuthor(null)
  }, [])

  const leave = React.useCallback(() => {
    visit.current++
    fresh.current = threadOf(null)
    outbox.current.clear()
    forget()
    setConversations([])
  }, [forget])

  const loadConversations = React.useCallback(async (target: YuvaClient) => {
    const page = await target.listConversations({ limit: 20 })
    if (owner.current !== target) return
    setConversations((list) => {
      const shown = list.find((item) => item.id === active.current)
      return shown && !page.items.some((item) => item.id === shown.id)
        ? upsertConversation(page.items, shown)
        : page.items
    })
    setConversationCursor(page.next_cursor)
  }, [])

  const loadThread = React.useCallback(async (target: YuvaClient, id: string, again = false) => {
    const mine = ++generation.current
    if (!again) {
      active.current = id
      setActiveId(id)
      setThreadLoading(true)
      setMessages(unsent(id))
      setMessageCursor(undefined)
      clearTypingShown()
      setTypingAuthor(null)
    }
    try {
      // Each answer is shown as it arrives: one that waits for the other goes stale behind realtime.
      await Promise.all([
        target.getConversation(id).then((conversation) => {
          if (generation.current === mine) setConversations((list) => upsertConversation(list, conversation))
        }),
        target.listMessages(id, { order: "desc", limit: PAGE_SIZE }).then((page) => {
          if (generation.current !== mine) return
          setMessages((list) =>
            page.items.map(fromServer).reduce(
              merge,
              list.filter((item) => item.status !== "sent")
            )
          )
          setMessageCursor(page.next_cursor)
        }),
      ])
    } finally {
      if (generation.current === mine) setThreadLoading(false)
    }
  }, [])

  React.useEffect(() => {
    if (!client) return
    owner.current = client
    let live = true
    let reloading: ReturnType<typeof setTimeout> | undefined
    // A split arrives as conversation.updated and resync_required, which one reload answers.
    const reloadSoon = () => {
      clearTimeout(reloading)
      reloading = setTimeout(() => {
        void loadConversations(client).catch(() => undefined)
        if (active.current) void loadThread(client, active.current, true).catch(() => undefined)
      }, RELOAD_WAIT_MS)
    }
    const apply = (event: ClientRealtimeMessage) => {
      if (event.type === "inbox.updated") setInbox(event.data)
      else if (event.type === "contact.updated") setContact(event.data)
      else if (event.type === "presence")
        setInbox((current) => (current ? { ...current, presence: event.data } : current))
      else if (event.type === "conversation.created") setConversations((list) => upsertConversation(list, event.data))
      else if (event.type === "conversation.removed") {
        const { id } = event.data
        setConversations((list) => list.filter((item) => item.id !== id))
        setDrafts((all) => moveDraft(all, id, NEW_DRAFT))
        for (const [key, item] of outbox.current) if (item.thread.id === id) outbox.current.delete(key)
        if (active.current === id) {
          forget()
          setRemoved(true)
        }
      } else if (event.type === "conversation.updated") {
        const { id, status, can_rate, rating } = event.data
        const known = listed.current.find((item) => item.id === id)
        const split_at = event.data.split_at ?? known?.split_at
        setConversations((list) =>
          list.map((item) => {
            const { ai_handling = item.ai_handling } = event.data
            return item.id === id ? { ...item, status, can_rate, rating, split_at, ai_handling } : item
          })
        )
        if (known && split_at !== known.split_at) reloadSoon()
      } else if (
        event.type === "message.created" ||
        event.type === "message.updated" ||
        event.type === "message.redacted"
      ) {
        const message = event.data
        const incoming = message.direction === "out"
        if (message.conversation_id === active.current) {
          setMessages((list) => merge(list, fromServer(message)))
          if (incoming) {
            clearTypingShown()
            setTypingAuthor(null)
          }
        }
        if (event.type === "message.redacted") {
          setConversations((list) =>
            list.map((item) =>
              item.id === message.conversation_id && item.last_message?.id === message.id
                ? { ...item, last_message: { ...item.last_message, text: "", redacted: true } }
                : item
            )
          )
        }
        if (event.type === "message.created") {
          setConversations((list) => {
            const current = list.find((item) => item.id === message.conversation_id)
            if (!current) return list
            const seen = message.conversation_id === active.current && document.visibilityState === "visible"
            return upsertConversation(list, {
              ...current,
              last_message: {
                id: message.id,
                author_type: message.author.type,
                text: preview(message.body),
                redacted: message.redacted,
                created_at: message.created_at,
              },
              last_message_at: message.created_at,
              unread: incoming && !seen ? true : current.unread,
            })
          })
        }
      } else if (event.type === "read") {
        const { conversation_id, read_at } = event.data
        setConversations((list) =>
          list.map((item) => (item.id === conversation_id ? { ...item, last_read_by_member_at: read_at } : item))
        )
      } else if (event.type === "typing") {
        if (event.data.conversation_id !== active.current) return
        clearTypingShown()
        if (!event.data.typing) return setTypingAuthor(null)
        setTypingAuthor(event.data.author)
        typingShown.current = setTimeout(() => setTypingAuthor(null), TYPING_SHOWN_MS)
      } else if (event.type === "resync_required") reloadSoon()
    }
    const offs = [
      client.on("event", apply),
      client.on("connection", ({ state }) => setConnection(state)),
      client.on("session", ({ session }) => {
        const before = known.current
        if (before && before.id !== session.contact.id) {
          leave()
          if (before.identified) setDrafts({})
          void loadConversations(client).catch(() => undefined)
        }
        known.current = session.contact
        setInbox(session.inbox)
        setContact(session.contact)
      }),
    ]
    // oxlint-disable-next-line react/set-state-in-effect -- loading from the client is syncing with an external system
    setLoading(true)
    setSkippedBy(readSkipped(client))
    ;(async () => {
      const session = await client.start()
      if (!live) return
      setInbox(session.inbox)
      setContact(session.contact)
      await loadConversations(client)
      if (!live) return
      setError(null)
      setLoading(false)
      await client.connect().catch(() => undefined)
    })().catch((failure: unknown) => {
      if (!live) return
      setError(failure)
      setLoading(false)
    })
    return () => {
      live = false
      owner.current = null
      clearTimeout(reloading)
      for (const off of offs) off()
      client.disconnect()
      clearTypingShown()
      known.current = null
      leave()
      setDrafts({})
    }
  }, [client, loadConversations, loadThread, forget, leave])

  const openNow = inbox?.open_now
  const opensAt = inbox?.opens_at
  React.useEffect(() => {
    if (!client || openNow !== false || !opensAt) return
    const at = Date.parse(opensAt)
    let live = true
    let timer: ReturnType<typeof setTimeout>
    const watch = () => {
      const now = Date.now()
      // A device clock that runs ahead asks early and finds the inbox still closed, so it asks again less and less often.
      const wait =
        now < at
          ? Math.min(at, new Date(now).setHours(24, 0, 0, 0)) - now + 100
          : Math.min(Math.max(now - at, OPENING_RETRY_MS), MAX_TIMER_MS)
      timer = setTimeout(() => {
        redraw()
        if (Date.now() < at) return watch()
        client
          .channelSettings()
          .then((next) => {
            if (live) setInbox(next)
          })
          .catch(() => undefined)
          .finally(() => {
            if (live) watch()
          })
      }, wait)
    }
    watch()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [client, openNow, opensAt])

  const open = React.useCallback(
    async (id: string | null) => {
      if (!client) return
      setRemoved(false)
      if (id === null) {
        forget()
        return
      }
      await loadThread(client, id)
    },
    [client, loadThread, forget]
  )

  const loadMoreConversations = React.useCallback(async () => {
    if (!client || !conversationCursor) return
    const page = await client.listConversations({ limit: 20, cursor: conversationCursor })
    if (owner.current !== client) return
    setConversations((list) => [...list, ...page.items.filter((item) => !list.some((known) => known.id === item.id))])
    setConversationCursor(page.next_cursor)
  }, [client, conversationCursor])

  const loadEarlier = React.useCallback(async () => {
    const id = active.current
    if (!client || !id || !messageCursor) return
    const mine = generation.current
    const page = await client.listMessages(id, { order: "desc", limit: PAGE_SIZE, cursor: messageCursor })
    if (generation.current !== mine) return
    setMessages((list) => page.items.map(fromServer).reduce(merge, list))
    setMessageCursor(page.next_cursor)
  }, [client, messageCursor])

  const deliver = React.useCallback(
    async (item: Outgoing) => {
      if (!client || owner.current !== client) return
      const mine = visit.current
      const { local, thread } = item
      const mark = (status: YuvaChatMessageStatus) => {
        item.local = { ...item.local, status }
        if (active.current === thread.id) setMessages((list) => merge(list, item.local))
      }
      mark("sending")
      if (thread.creating) {
        await thread.creating
        if (visit.current !== mine) return
        if (thread.id === null) return mark("error")
      }
      const { id } = thread
      const choice = id === null ? thread.choice : null
      const input = {
        body: local.body || undefined,
        files: item.files,
        client_id: local.clientId,
        ask_person: local.askPerson || choice === "person" || undefined,
        ai_consent: choice === "agent" || undefined,
      }
      let created: () => void = () => undefined
      if (id === null) thread.creating = new Promise((resolve) => (created = resolve))
      try {
        let sent: ClientMessage
        if (id) {
          sent = await client.sendMessage(id, input)
          if (visit.current !== mine) return
          if (local.askPerson)
            setConversations((list) => list.map((row) => (row.id === id ? { ...row, ai_handling: false } : row)))
        } else {
          const { conversation, message } = await client.startConversation({
            ...input,
            help_article_id: helpArticle.current,
          })
          if (visit.current !== mine) return
          sent = message
          thread.id = conversation.id
          fresh.current = threadOf(null)
          setAiChoice(null)
          if (active.current === null) {
            active.current = conversation.id
            setActiveId(conversation.id)
          }
          setConversations((list) => upsertConversation(list, conversation))
          setDrafts((all) => moveDraft(all, NEW_DRAFT, conversation.id))
        }
        outbox.current.delete(local.id)
        if (sent.conversation_id === active.current) setMessages((list) => merge(list, fromServer(sent)))
      } catch (failure) {
        if (visit.current !== mine) return
        mark("error")
        if (!(failure instanceof ApiError)) throw failure
      } finally {
        if (id === null) thread.creating = null
        created()
      }
    },
    [client]
  )

  const post = React.useCallback(
    async (text: string, files: File[], thread: Thread, askPerson?: boolean) => {
      const clientId = newId()
      const local: YuvaChatMessage = {
        id: `local:${clientId}`,
        clientId,
        direction: "in",
        author: { type: "contact" },
        body: text,
        attachments: [],
        redacted: false,
        files: files.map((file) => ({ name: file.name, size: file.size, type: file.type })),
        createdAt: new Date().toISOString(),
        status: "sending",
        askPerson,
      }
      typingOut.current.on = false
      if (typingOut.current.idle) clearTimeout(typingOut.current.idle)
      const item = { local, files, thread }
      outbox.current.set(local.id, item)
      await deliver(item)
    },
    [deliver]
  )

  const send = React.useCallback(
    async ({ body, files: picked = [] }: YuvaChatSendInput) => {
      const text = body?.trim() ?? ""
      if (!client || owner.current !== client || (!text && picked.length === 0)) return
      if (active.current) return post(text, picked, threadOf(active.current))
      const thread = fresh.current
      const first = unsent(null).length === 0
      if (first) thread.choice = aiChoice
      await post(text, picked, thread, (first && aiChoice === "person") || undefined)
    },
    [client, post, aiChoice]
  )

  const askPerson = React.useCallback(
    async (body: string) => {
      if (client && owner.current === client && active.current) await post(body, [], threadOf(active.current), true)
    },
    [client, post]
  )

  const retry = React.useCallback(
    async (id: string) => {
      const item = outbox.current.get(id)
      if (item?.local.status !== "error") return
      await deliver(item)
    },
    [deliver]
  )

  const discard = React.useCallback((id: string) => {
    outbox.current.delete(id)
    setMessages((list) => list.filter((item) => item.id !== id))
  }, [])

  const setDraft = React.useCallback(
    (change: YuvaChatDraftChange, conversationId: string | null = active.current) => {
      if (owner.current !== client) return
      const key = conversationId ?? NEW_DRAFT
      setDrafts((all) => {
        const draft = all[key] ?? emptyDraft
        return { ...all, [key]: { ...draft, ...(typeof change === "function" ? change(draft) : change) } }
      })
    },
    [client]
  )

  const setTyping = React.useCallback(
    (on: boolean) => {
      const id = active.current
      const state = typingOut.current
      if (!client || !id) return
      if (state.idle) clearTimeout(state.idle)
      state.idle = null
      if (on) {
        state.idle = setTimeout(() => {
          state.idle = null
          if (!state.on) return
          state.on = false
          void client.setTyping(id, false).catch(() => undefined)
        }, TYPING_IDLE_MS)
        if (state.on && Date.now() - state.at < TYPING_REPEAT_MS) return
      } else if (!state.on) return
      state.on = on
      state.at = Date.now()
      void client.setTyping(id, on).catch(() => undefined)
    },
    [client]
  )

  const markRead = React.useCallback(async () => {
    const id = active.current
    if (!client || !id) return
    const state = await client.markRead(id)
    if (owner.current !== client) return
    setConversations((list) => list.map((item) => (item.id === id ? { ...item, unread: state.unread } : item)))
  }, [client])

  const rate = React.useCallback(
    async (rating: Rating, comment?: string) => {
      const id = active.current
      if (!client || !id) return
      const updated = await client.rate(id, rating, comment)
      if (owner.current !== client) return
      setConversations((list) => upsertConversation(list, updated))
    },
    [client]
  )

  const openAttachment = React.useCallback(
    async (attachment: ClientAttachment) => {
      if (!client) return
      const blob = await client.attachment(attachment.id)
      const url = URL.createObjectURL(new Blob([blob], { type: attachment.content_type }))
      const link = document.createElement("a")
      link.href = url
      link.download = attachment.filename
      link.rel = "noopener"
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    },
    [client]
  )

  const saveEmail = React.useCallback(
    async (email: string) => {
      if (!client) return
      const saved = await client.setEmail(email)
      if (owner.current === client) setContact(saved)
    },
    [client]
  )

  const conversation = conversations.find((item) => item.id === activeId) ?? null
  const ask = askFor(inbox, contact)
  const askNow = ask?.before
    ? activeId === null && messages.length === 0
    : (ask?.required || skippedBy !== contact?.id) &&
      conversation?.kind !== "feedback" &&
      messages.some((item) => item.author.type === "contact")
  const asking = askNow ? ask : null
  const askingAfter = !!asking && !asking.before

  const contactId = contact?.id
  const skipDetails = React.useCallback(() => {
    if (!client || !contactId) return
    writeSkipped(client, contactId)
    setSkippedBy(contactId)
  }, [client, contactId])

  const saveDetails = React.useCallback(
    async (details: ClientContactUpdate) => {
      if (!client) return
      try {
        const saved = await client.updateContact(details)
        if (owner.current !== client) return
        setContact(saved)
        if (askingAfter) skipDetails()
      } catch (failure) {
        if (owner.current !== client || !(failure instanceof ApiError) || failure.code !== "forbidden") throw failure
        setInbox((current) => (current ? { ...current, chat: { ...current.chat, pre_chat: undefined } } : current))
      }
    },
    [client, askingAfter, skipDetails]
  )

  const lastIncoming = [...messages].reverse().find((item) => item.direction === "out" && item.status === "sent")?.id
  const unread = conversation?.unread ?? false
  React.useEffect(() => {
    if (!unread || !lastIncoming || document.visibilityState !== "visible") return
    void markRead().catch(() => undefined)
  }, [unread, lastIncoming, markRead])

  return {
    loading,
    error,
    inbox,
    contact,
    connection,
    conversations,
    hasMoreConversations: !!conversationCursor,
    loadMoreConversations,
    activeId,
    conversation,
    open,
    removed,
    threadLoading,
    messages,
    hasEarlier: !!messageCursor,
    loadEarlier,
    typing,
    memberReadAt: conversation?.last_read_by_member_at ?? null,
    draft: drafts[activeId ?? NEW_DRAFT] ?? emptyDraft,
    setDraft,
    send,
    retry,
    discard,
    setTyping,
    markRead,
    rate,
    openAttachment,
    saveEmail,
    asking,
    saveDetails,
    skipDetails,
    aiFirst: activeId === null && messages.length === 0 && inbox?.ai?.now ? inbox.ai : null,
    aiChoice,
    chooseAi: setAiChoice,
    canAskPerson: !!conversation?.ai_handling && !messages.some((item) => item.askPerson),
    askPerson,
  }
}
