import { useCallback, useMemo } from "react"
import { useRoute } from "@hamur/adapter-react"

import { fromViewFilters } from "@/features/inbox/views/filters"
import { useView } from "@/features/inbox/views/queries"
import { useQueryString } from "@/hooks/use-query"
import type { ConversationFilters } from "@/lib/keys"
import { useProduct } from "@/lib/products"

export const STATUS_VIEWS = ["todo", "waiting", "snoozed", "done"] as const
const MENU_VIEWS = [
  "all",
  "ai",
  "automatic",
  "mentions",
  "suggested",
  "starred",
  "sent",
  "drafts",
  "scheduled",
  "spam",
  "trash",
] as const

export type InboxView = (typeof STATUS_VIEWS)[number] | (typeof MENU_VIEWS)[number]
type InboxKind = "chat" | "mail" | "feedback"

const KINDS: readonly string[] = ["chat", "mail", "feedback"]
const VIEWS: readonly string[] = [...STATUS_VIEWS, ...MENU_VIEWS]
const API_FILTERS = [
  "label_id",
  "team",
  "team_id",
  "priority",
  "sla_state",
  "sla_breached_after",
  "sla_breached_before",
  "sla_policy_id",
  "origin",
  "automatic",
  "broadcast_id",
  "help_article_id",
  "site",
  "channel_kind",
  "category",
  "ai_state",
  "ai_reason",
] as const
const NARROWING = ["kind", "assignee", "unread", "order", ...API_FILTERS] as const
const PASSING = ["m", "compose", "draft", "new", "contact", "thread"]

const viewFilters: Partial<Record<InboxView, ConversationFilters>> = {
  todo: { status: ["open"], sort: "waiting" },
  waiting: { status: ["pending"] },
  snoozed: { status: ["snoozed"] },
  done: { status: ["closed"] },
  ai: { ai_state: ["handling"] },
  automatic: { status: ["open"], automatic: true },
  starred: { starred: true },
  sent: { sent: "mine" },
  scheduled: { scheduled: "mine" },
  spam: { spam: true },
  trash: { trashed: true },
}

export const kindFilters: Record<InboxKind, Pick<ConversationFilters, "purpose" | "kind">> = {
  chat: { purpose: "support", kind: ["conversation"] },
  mail: { purpose: "mail" },
  feedback: { kind: ["feedback"] },
}

const ORDERS: Record<string, ConversationFilters["sort"]> = {
  oldest: "waiting",
  due: "sla_due",
  priority: "priority",
  recent: "last_activity",
}

type InboxChange = Record<string, string | undefined>

export const toAutomatic = (inbox?: string): InboxChange => ({
  view: "automatic",
  inbox,
  kind: undefined,
  automatic: undefined,
})

export function inboxHref(search: string | URLSearchParams, change: InboxChange = {}, id?: string | null) {
  const next = new URLSearchParams(search)
  const implied = () => (next.get("q") ? "all" : "todo")
  const view = next.get("view") ?? implied()
  for (const key of PASSING) next.delete(key)
  for (const [key, value] of Object.entries(change)) {
    if (value) next.set(key, value)
    else next.delete(key)
  }
  if (!("view" in change)) next.set("view", view)
  if (next.get("view") === implied()) next.delete("view")
  if (next.get("view") !== "automatic") next.delete("inbox")
  const out = next.toString()
  return `/inbox${id ? `/${id}` : ""}${out ? `?${out}` : ""}`
}

export function useInboxLink() {
  const { path: pathname } = useRoute()
  const search = useQueryString()
  const product = useProduct().id
  return (change: InboxChange, id?: string) =>
    pathname.startsWith("/inbox") ? inboxHref(search, change, id) : inboxHref("", { product, ...change }, id)
}

function fieldsOf(params: URLSearchParams) {
  return [...params].filter(([key]) => key.startsWith("field."))
}

export function useInboxAddress() {
  const search = useQueryString()
  const id = (useRoute().params as { conversationId?: string }).conversationId ?? null
  const params = useMemo(() => new URLSearchParams(search), [search])
  const q = params.get("q") ?? ""
  const raw = params.get("view") ?? ""
  const savedId = /^[0-9a-f-]{36}$/i.test(raw) ? raw : null
  const saved = useView(savedId)
  const savedFilters = saved.data?.filters
  const view: InboxView = VIEWS.includes(raw) ? (raw as InboxView) : q || savedId ? "all" : "todo"
  const { id: product, product: scope } = useProduct()
  const kindParam = params.get("kind") ?? ""
  const kind = KINDS.includes(kindParam) ? (kindParam as InboxKind) : undefined
  const assignee = params.get("assignee") ?? ""
  const order = params.get("order") ?? ""
  const inbox = view === "automatic" ? (params.get("inbox") ?? "") : ""
  const counted = view === "todo" && (!assignee || assignee === "unassigned")

  const filters = useMemo<ConversationFilters>(() => {
    const picked: Record<string, string> = Object.fromEntries(fieldsOf(params))
    for (const key of API_FILTERS) {
      const value = params.get(key)
      if (value) picked[key] = value
    }
    const base = savedId ? fromViewFilters(savedFilters ?? {}) : (viewFilters[view] ?? {})
    const own = fromViewFilters(picked)
    return {
      ...base,
      ...(counted ? { automatic: false } : {}),
      ...(inbox ? { inbox_id: inbox } : {}),
      ...(kind ? kindFilters[kind] : {}),
      ...own,
      ...(base.fields || own.fields ? { fields: { ...base.fields, ...own.fields } } : {}),
      ...(product ? { product_inbox_id: product } : {}),
      ...(assignee ? { assignee } : {}),
      ...(ORDERS[order] ? { sort: ORDERS[order] } : {}),
      ...(q ? { q } : {}),
    }
  }, [params, savedId, savedFilters, view, counted, inbox, kind, product, assignee, order, q])

  const href = useCallback((change: InboxChange = {}, to?: string | null) => inboxHref(search, change, to), [search])
  const narrowed = NARROWING.some((key) => params.has(key)) || fieldsOf(params).length > 0
  const cleared = useMemo<InboxChange>(
    () =>
      Object.fromEntries([...NARROWING, "q", ...fieldsOf(params).map(([key]) => key)].map((key) => [key, undefined])),
    [params]
  )

  return {
    id,
    params,
    view,
    saved: savedId ? { id: savedId, view: saved.data, error: saved.error } : null,
    ready: !savedId || !saved.isPending,
    product,
    scope,
    kind,
    assignee,
    inbox,
    order,
    unread: params.get("unread") === "1",
    q,
    filters,
    narrowed,
    cleared,
    href,
  }
}

export type InboxAddress = ReturnType<typeof useInboxAddress>
